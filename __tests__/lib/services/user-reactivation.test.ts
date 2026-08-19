// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";
import { reactivateMobileUser } from "@/lib/services/user-reactivation";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUser: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    mobileUserProfile: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/db/redis", () => ({
  redis: {
    set: vi.fn().mockResolvedValue("OK"),
  },
}));

vi.mock("@/lib/services/sms", () => ({
  ESBSMSService: {
    sendSMS: vi.fn().mockResolvedValue({ success: true }),
  },
}));

vi.mock("@/lib/services/email", () => ({
  emailService: {
    sendWelcomeWithCredentials: vi.fn().mockResolvedValue(true),
  },
}));

vi.mock("bcryptjs", () => ({
  default: {
    hash: vi.fn().mockResolvedValue("hashed-password"),
  },
}));

import { prisma } from "@/lib/db/prisma";
import { redis } from "@/lib/db/redis";
import { ESBSMSService } from "@/lib/services/sms";
import { emailService } from "@/lib/services/email";

const mockBlockedUser = {
  id: 1,
  username: "testuser",
  phoneNumber: "+265999000111",
  emailNotifications: true,
  smsNotifications: true,
  isBlocked: true,
  blockedAt: new Date("2024-01-01"),
  blockedBy: "admin-1",
  blockReason: "Suspicious activity",
  profile: {
    firstName: "John",
    lastName: "Doe",
    email: "john@example.com",
  },
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("reactivateMobileUser", () => {
  it("throws when user is not found", async () => {
    vi.mocked(prisma.mobileUser.findUnique as any).mockResolvedValue(null);

    await expect(reactivateMobileUser(999, "client-1")).rejects.toThrow(
      "User not found: 999"
    );
  });

  it("throws when user is not blocked", async () => {
    vi.mocked(prisma.mobileUser.findUnique as any).mockResolvedValue({
      ...mockBlockedUser,
      isBlocked: false,
    });

    await expect(reactivateMobileUser(1, "client-1")).rejects.toThrow(
      "User 1 is not blocked"
    );
  });

  it("reactivates user, updates password, sets redis flag, and sends notifications", async () => {
    vi.mocked(prisma.mobileUser.findUnique as any).mockResolvedValue(
      mockBlockedUser
    );
    vi.mocked(prisma.mobileUser.update as any).mockResolvedValue({
      ...mockBlockedUser,
      isBlocked: false,
      isActive: true,
    });

    const result = await reactivateMobileUser(1, "client-1");

    expect(result.success).toBe(true);
    expect(result.userId).toBe(1);
    expect(result.tempPassword).toMatch(/^\d{6}$/);
    expect(result.message).toBe("User reactivated successfully");

    // Verify user update
    expect(prisma.mobileUser.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: {
        isActive: true,
        isBlocked: false,
        blockedAt: null,
        blockedBy: null,
        blockReason: null,
        passwordHash: "hashed-password",
      },
    });

    // Verify Redis flag
    expect(redis.set).toHaveBeenCalledWith("RESET_PASSWORD:1", "true");

    // Verify SMS
    expect(ESBSMSService.sendSMS).toHaveBeenCalledWith(
      "+265999000111",
      expect.stringContaining("Welcome to FDH Mobile Banking! Your username is: testuser"),
      1,
      "welcome"
    );

    // Verify email
    expect(emailService.sendWelcomeWithCredentials).toHaveBeenCalledWith(
      "john@example.com",
      "John",
      "testuser",
      expect.any(String)
    );
  });

  it("does not send SMS when smsNotifications is false", async () => {
    vi.mocked(prisma.mobileUser.findUnique as any).mockResolvedValue({
      ...mockBlockedUser,
      smsNotifications: false,
    });
    vi.mocked(prisma.mobileUser.update as any).mockResolvedValue({
      ...mockBlockedUser,
      isBlocked: false,
      isActive: true,
    });

    await reactivateMobileUser(1, "client-1");

    expect(ESBSMSService.sendSMS).not.toHaveBeenCalled();
    expect(emailService.sendWelcomeWithCredentials).toHaveBeenCalled();
  });

  it("does not send email when emailNotifications is false", async () => {
    vi.mocked(prisma.mobileUser.findUnique as any).mockResolvedValue({
      ...mockBlockedUser,
      emailNotifications: false,
    });
    vi.mocked(prisma.mobileUser.update as any).mockResolvedValue({
      ...mockBlockedUser,
      isBlocked: false,
      isActive: true,
    });

    await reactivateMobileUser(1, "client-1");

    expect(ESBSMSService.sendSMS).toHaveBeenCalled();
    expect(emailService.sendWelcomeWithCredentials).not.toHaveBeenCalled();
  });

  it("handles missing profile gracefully", async () => {
    vi.mocked(prisma.mobileUser.findUnique as any).mockResolvedValue({
      ...mockBlockedUser,
      profile: null,
    });
    vi.mocked(prisma.mobileUser.update as any).mockResolvedValue({
      ...mockBlockedUser,
      isBlocked: false,
      isActive: true,
    });

    const result = await reactivateMobileUser(1, "client-1");

    expect(result.success).toBe(true);
    expect(emailService.sendWelcomeWithCredentials).not.toHaveBeenCalled();
    expect(ESBSMSService.sendSMS).toHaveBeenCalled();
  });
});
