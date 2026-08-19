import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Mocks ──
// Spy on ESBClient.prototype.post BEFORE services import it.
const mockESBPost = vi.fn();

vi.mock("@/lib/db/redis", () => ({
  redis: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue("OK"),
    del: vi.fn().mockResolvedValue(1),
  },
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUser: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
    },
    sMSNotification: {
      create: vi.fn().mockResolvedValue({ id: 1 }),
      update: vi.fn().mockResolvedValue({ id: 1 }),
    },
    deviceLoginAttempt: {
      create: vi.fn().mockResolvedValue({ id: "attempt-1" }),
    },
    systemConfiguration: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
  },
}));

vi.mock("@/lib/services/otp-service", () => ({
  OtpService: {
    generate: vi.fn().mockResolvedValue("123456"),
    consumeVerifiedToken: vi.fn(),
  },
  OtpPurpose: {
    PASSWORD_RESET: "PASSWORD_RESET",
    PASSWORD_CHANGE: "PASSWORD_CHANGE",
  },
  OtpError: class extends Error {},
}));

vi.mock("@/lib/auth/password-history", () => ({
  updateMobilePasswordWithHistory: vi.fn(),
  PasswordReuseError: class extends Error {
    constructor(message: string) {
      super(message);
      this.name = "PasswordReuseError";
    }
  },
}));

vi.mock("@/lib/services/email", () => ({
  emailService: {
    // Real emailService.sendOTP returns Promise<boolean> - true on success.
    sendOTP: vi.fn().mockResolvedValue(true),
  },
}));

vi.mock("bcryptjs", () => ({
  default: { compare: vi.fn().mockResolvedValue(true) },
}));

vi.mock("crypto", () => ({
  default: {
    randomUUID: vi.fn().mockReturnValue("reset-token-uuid"),
  },
}));

import { ESBClient } from "@/lib/services/shared/esb-client";
vi.spyOn(ESBClient.prototype, "post").mockImplementation((...args: any[]) => mockESBPost(...args));

import { passwordResetResolvers } from "@/lib/graphql/schema/resolvers/passwordReset";
import { prisma } from "@/lib/db/prisma";
import { redis } from "@/lib/db/redis";
import { emailService } from "@/lib/services/email";
import { OtpService } from "@/lib/services/otp-service";
import { updateMobilePasswordWithHistory } from "@/lib/auth/password-history";

const baseUser = {
  id: 1,
  username: "faithm60661",
  phoneNumber: "265999066066",
  customerNumber: "137397",
  context: "MOBILE_BANKING",
  isActive: true,
  isBlocked: false,
  isDeregistered: false,
  secretHash: "$2b$12$hashedsecret",
  smsNotifications: true,
  emailNotifications: false,
  profile: {
    firstName: "Faith",
    lastName: "Million",
    email: "fmillion@fdh.co.mw",
  },
};

const input = {
  username: "faithm60661",
  secret: "correct-secret",
  context: "MOBILE_BANKING",
  deviceId: "device-123",
  deviceName: "Redmi 2201117TY",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.mobileUser.findFirst).mockResolvedValue(baseUser as any);
  mockESBPost.mockResolvedValue({
    ok: true,
    status: 200,
    data: { messageId: "esb-msg-123" },
  });
});

describe("initiatePasswordReset — end-to-end with mocked ESB", () => {
  it("sends OTP via SMS and returns reset token when ESB succeeds", async () => {
    const result = await passwordResetResolvers.Mutation.initiatePasswordReset(undefined, { input });

    expect(result.success).toBe(true);
    expect(result.resetToken).toBe("reset-token-uuid");
    expect(result.otpSentTo).toContain("***6066");
    expect(result.message).toContain("OTP sent");

    // 1. User looked up by username + context + isActive
    expect(prisma.mobileUser.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          username: "faithm60661",
          context: "MOBILE_BANKING",
          isActive: true,
        }),
        include: { profile: true },
      })
    );

    // 2. Reset token stored in Redis with 5-min TTL
    expect(redis.set).toHaveBeenCalledWith(
      "otp:reset_token:reset-token-uuid",
      "1",
      "EX",
      5 * 60
    );

    // 3. SMS notification logged
    expect(prisma.sMSNotification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 1,
          msisdn: "265999066066",
          status: "ready",
          message: expect.stringContaining("Your verification code is: 123456"),
        }),
      })
    );

    // 4. ESB gateway called with correct payload
    expect(mockESBPost).toHaveBeenCalledWith(
      "https://abakula.kamstar.tech/esb/sent-messages/v1/sent-messages",
      expect.objectContaining({
        client: "d79b32b5-b9a8-41de-b215-b038a913f619",
        message: expect.stringContaining("123456"),
        phoneNumber: "265999066066",
      })
    );

    // 5. Login attempt recorded as pending verification
    expect(prisma.deviceLoginAttempt.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          mobileUserId: 1,
          deviceId: "device-123",
          attemptType: "OTP_VERIFY",
          status: "PENDING_VERIFICATION",
        }),
      })
    );
  });

  it("returns 'Failed to send OTP' when ESB SMS fails and email is disabled", async () => {
    mockESBPost.mockResolvedValue({
      ok: false,
      status: 400,
      error: "There is no rule matching the destination 265999066066",
      data: null,
      raw: { message: "There is no rule matching the destination 265999066066" },
    });
    // notificationService still tries email as a fallback for OTP delivery
    // even when the user's emailNotifications preference is off (auth-critical
    // messages always attempt every available channel) - so for this test to
    // exercise the "nothing worked" path, the fallback must also fail.
    // Fails both the fallback attempt and the last-resort retry, without
    // leaking a persistent override into later tests (mockResolvedValueOnce
    // reverts to the module-level default once consumed).
    vi.mocked(emailService.sendOTP)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false);

    const result = await passwordResetResolvers.Mutation.initiatePasswordReset(undefined, { input });

    expect(result.success).toBe(false);
    expect(result.message).toBe("Failed to deliver OTP via SMS or email");
    expect(result.resetToken).toBeNull();
    expect(result.otpSentTo).toBeNull();

    // Reset token should be cleaned up on failure
    expect(redis.del).toHaveBeenCalledWith("otp:reset_token:reset-token-uuid");

    // No login attempt should be recorded when send fails
    expect(prisma.deviceLoginAttempt.create).not.toHaveBeenCalled();
  });

  it("falls back to email when SMS fails but email is enabled", async () => {
    vi.mocked(prisma.mobileUser.findFirst).mockResolvedValue({
      ...baseUser,
      emailNotifications: true,
    } as any);

    mockESBPost.mockResolvedValue({
      ok: false,
      status: 400,
      error: "There is no rule matching the destination 265999066066",
      data: null,
      raw: null,
    });

    const result = await passwordResetResolvers.Mutation.initiatePasswordReset(undefined, { input });

    expect(result.success).toBe(true);
    expect(result.resetToken).toBe("reset-token-uuid");
    expect(result.otpSentTo).toContain("f***@fdh.co.mw");

    // Email fallback used
    expect(emailService.sendOTP).toHaveBeenCalledWith(
      "fmillion@fdh.co.mw",
      "123456",
      "Faith Million"
    );

    // Reset token should NOT be deleted because email fallback succeeded
    expect(redis.del).not.toHaveBeenCalled();
  });

  it("returns 'No phone number or email is enabled' when both channels are disabled", async () => {
    vi.mocked(prisma.mobileUser.findFirst).mockResolvedValue({
      ...baseUser,
      phoneNumber: null,
      smsNotifications: false,
      emailNotifications: false,
      profile: { ...baseUser.profile, email: null },
    } as any);

    const result = await passwordResetResolvers.Mutation.initiatePasswordReset(undefined, { input });

    expect(result.success).toBe(false);
    expect(result.message).toContain("no phone number or email address");
    expect(mockESBPost).not.toHaveBeenCalled();
    expect(emailService.sendOTP).not.toHaveBeenCalled();
  });

  it("propagates unexpected errors instead of swallowing them", async () => {
    vi.mocked(prisma.mobileUser.findFirst).mockRejectedValue(new Error("Database connection lost"));

    await expect(
      passwordResetResolvers.Mutation.initiatePasswordReset(undefined, { input })
    ).rejects.toThrow("Database connection lost");
  });
});

describe("verifyResetOTP — unexpected error propagation", () => {
  it("propagates unexpected errors instead of swallowing them", async () => {
    vi.mocked(redis.get).mockRejectedValue(new Error("Redis connection lost"));

    await expect(
      passwordResetResolvers.Mutation.verifyResetOTP(undefined, {
        input: { resetToken: "reset-token", otp: "123456", deviceId: "device-123" },
      })
    ).rejects.toThrow("Redis connection lost");
  });
});

describe("completePasswordReset — unexpected error propagation", () => {
  it("propagates unexpected errors instead of swallowing them", async () => {
    vi.mocked(OtpService.consumeVerifiedToken as any).mockResolvedValue({
      userId: 1,
      purpose: "PASSWORD_RESET",
      metadata: { deviceId: "device-123" },
    });
    (updateMobilePasswordWithHistory as any).mockResolvedValue(undefined);
    vi.mocked(prisma.mobileUser.findUnique).mockRejectedValue(new Error("Database connection lost"));

    await expect(
      passwordResetResolvers.Mutation.completePasswordReset(undefined, {
        input: { verifiedToken: "verified-token", newPassword: "newPass123", deviceId: "device-123" },
      })
    ).rejects.toThrow("Database connection lost");
  });
});
