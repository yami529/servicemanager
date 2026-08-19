import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUser: {
      findUnique: vi.fn(),
    },
    deviceSession: {
      updateMany: vi.fn(),
    },
  },
}));

vi.mock("@/lib/db/redis", () => ({
  redis: {
    del: vi.fn(),
  },
}));

vi.mock("bcryptjs", () => ({
  default: { compare: vi.fn() },
}));

vi.mock("@/lib/services/otp-service", () => ({
  OtpService: {
    consumeVerifiedToken: vi.fn(),
  },
  OtpPurpose: {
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

import { prisma } from "@/lib/db/prisma";
import { redis } from "@/lib/db/redis";
import { changePasswordResolvers } from "@/lib/graphql/schema/resolvers/changePassword";
import bcrypt from "bcryptjs";
import { OtpService } from "@/lib/services/otp-service";
import {
  updateMobilePasswordWithHistory,
  PasswordReuseError,
} from "@/lib/auth/password-history";

const context = {
  userId: 1,
  sessionId: "current-session",
};

const baseInput = {
  oldPassword: "oldPass123",
  newPassword: "newPass123",
  confirmPassword: "newPass123",
  verifiedToken: "verified-token",
};

const baseUser = {
  id: 1,
  passwordHash: "hashed-password",
};

beforeEach(() => vi.clearAllMocks());

describe("changePassword", () => {
  it("returns {success:false, message} when new passwords do not match", async () => {
    const result = await changePasswordResolvers.Mutation.changePassword(
      undefined,
      { input: { ...baseInput, confirmPassword: "different" } },
      context
    );

    expect(result).toEqual({
      success: false,
      message: "New passwords do not match",
    });
  });

  it("returns {success:false, message} when new password is too short", async () => {
    const result = await changePasswordResolvers.Mutation.changePassword(
      undefined,
      { input: { ...baseInput, newPassword: "short", confirmPassword: "short" } },
      context
    );

    expect(result).toEqual({
      success: false,
      message: "Password must be at least 6 characters long",
    });
  });

  it("returns {success:false, message} when user is not found or has no password", async () => {
    vi.mocked(prisma.mobileUser.findUnique).mockResolvedValue(null);

    const result = await changePasswordResolvers.Mutation.changePassword(
      undefined,
      { input: baseInput },
      context
    );

    expect(result).toEqual({
      success: false,
      message: "User not found or password not set",
    });
  });

  it("returns {success:false, message} when old password is incorrect", async () => {
    vi.mocked(prisma.mobileUser.findUnique).mockResolvedValue(baseUser as any);
    vi.mocked(bcrypt.compare as any).mockResolvedValue(false);

    const result = await changePasswordResolvers.Mutation.changePassword(
      undefined,
      { input: baseInput },
      context
    );

    expect(result).toEqual({
      success: false,
      message: "Current password is incorrect",
    });
  });

  it("returns {success:false, message} when verified token is invalid/expired", async () => {
    vi.mocked(prisma.mobileUser.findUnique).mockResolvedValue(baseUser as any);
    vi.mocked(bcrypt.compare as any).mockResolvedValue(true);
    vi.mocked(OtpService.consumeVerifiedToken as any).mockRejectedValue(
      new Error("Invalid or expired verified token")
    );

    const result = await changePasswordResolvers.Mutation.changePassword(
      undefined,
      { input: baseInput },
      context
    );

    expect(result).toEqual({
      success: false,
      message: "Invalid or expired verified token",
    });
  });

  it("returns {success:false, message} when new password reuses a previous password", async () => {
    vi.mocked(prisma.mobileUser.findUnique).mockResolvedValue(baseUser as any);
    vi.mocked(bcrypt.compare as any).mockResolvedValue(true);
    vi.mocked(OtpService.consumeVerifiedToken as any).mockResolvedValue({ userId: 1, purpose: "PASSWORD_CHANGE" });
    (updateMobilePasswordWithHistory as any).mockRejectedValue(
      new (PasswordReuseError as any)("Password has been used before")
    );

    const result = await changePasswordResolvers.Mutation.changePassword(
      undefined,
      { input: baseInput },
      context
    );

    expect(result).toEqual({
      success: false,
      message: "Password has been used before",
    });
  });

  it("returns {success:true, message} on a successful change", async () => {
    vi.mocked(prisma.mobileUser.findUnique).mockResolvedValue(baseUser as any);
    vi.mocked(bcrypt.compare as any).mockResolvedValue(true);
    vi.mocked(OtpService.consumeVerifiedToken as any).mockResolvedValue({ userId: 1, purpose: "PASSWORD_CHANGE" });
    (updateMobilePasswordWithHistory as any).mockResolvedValue(undefined);
    vi.mocked(redis.del).mockResolvedValue(1);
    vi.mocked(prisma.deviceSession.updateMany).mockResolvedValue({ count: 0 });

    const result = await changePasswordResolvers.Mutation.changePassword(
      undefined,
      { input: baseInput },
      context
    );

    expect(result).toEqual({
      success: true,
      message: "Password changed successfully",
    });
  });

  it("propagates genuinely unexpected errors instead of swallowing them", async () => {
    vi.mocked(prisma.mobileUser.findUnique).mockResolvedValue(baseUser as any);
    vi.mocked(bcrypt.compare as any).mockResolvedValue(true);
    vi.mocked(OtpService.consumeVerifiedToken as any).mockResolvedValue({ userId: 1, purpose: "PASSWORD_CHANGE" });
    (updateMobilePasswordWithHistory as any).mockResolvedValue(undefined);
    vi.mocked(redis.del).mockRejectedValue(new Error("Redis connection lost"));

    await expect(
      changePasswordResolvers.Mutation.changePassword(undefined, { input: baseInput }, context)
    ).rejects.toThrow("Redis connection lost");
  });
});
