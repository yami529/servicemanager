import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUser: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    mobileUserPasswordHistory: {
      findMany: vi.fn(),
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
    deviceLoginAttempt: {
      create: vi.fn().mockResolvedValue({}),
    },
    mobileDevice: {
      findFirst: vi.fn(),
    },
    mobileUserAccount: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    mobileUserProfile: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
    appScreen: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    deviceSession: {
      updateMany: vi.fn(),
      create: vi.fn(),
    },
    $transaction: vi.fn(async (callback) => callback({
      mobileUser: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      mobileUserPasswordHistory: {
        findMany: vi.fn(),
        create: vi.fn(),
        deleteMany: vi.fn(),
      },
      mobileDevice: {
        findFirst: vi.fn().mockResolvedValue(null),
        update: vi.fn(),
        updateMany: vi.fn(),
      },
      deviceSession: {
        updateMany: vi.fn(),
        create: vi.fn(),
      },
    })),
  },
}));

vi.mock("@/lib/db/redis", () => ({
  redis: {
    get: vi.fn().mockResolvedValue(null),
  },
}));

vi.mock("bcryptjs", () => ({
  default: { compare: vi.fn(), hash: vi.fn() },
}));

vi.mock("jsonwebtoken", () => ({
  default: {
    sign: vi.fn(() => "mock-token"),
  },
}));

vi.mock("@/lib/graphql/pubsub", () => ({
  pubsub: {
    publish: vi.fn(),
  },
  EVENTS: {
    LOGIN_ATTEMPT_RECORDED: "LOGIN_ATTEMPT_RECORDED",
    MOBILE_USER_CREATED: "MOBILE_USER_CREATED",
    MOBILE_USER_UPDATED: "MOBILE_USER_UPDATED",
  },
}));

vi.mock("@/lib/services/background/login-sync", () => ({
  syncUserAccountsOnLogin: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/events/account-events", () => ({
  accountEvents: {
    emit: vi.fn(),
  },
  AccountEvent: {
    USER_LOGIN: "USER_LOGIN",
  },
}));

vi.mock("crypto", () => ({
  default: {
    randomUUID: vi.fn(() => "mock-session-id"),
    createHash: vi.fn(() => ({
      update: vi.fn().mockReturnThis(),
      digest: vi.fn(() => "mock-hash"),
    })),
  },
}));

import { prisma } from "@/lib/db/prisma";
import { authResolvers } from "@/lib/graphql/schema/resolvers/auth";
import bcrypt from "bcryptjs";
import {
  updateMobilePasswordWithHistory,
  PasswordReuseError,
} from "@/lib/auth/password-history";

const baseUser = {
  id: 1,
  username: "testuser",
  phoneNumber: "+265990000001",
  customerNumber: "CUS001",
  passwordHash: "$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewY5GyYIBL0dKzGK",
  context: "MOBILE_BANKING",
  isActive: true,
  isBlocked: false,
  isDeregistered: false,
  failedLoginAttempts: 0,
  secretHash: null,
  allowMultiSession: false,
  createdAt: new Date("2024-01-01"),
  updatedAt: new Date("2024-01-01"),
};

beforeEach(() => vi.clearAllMocks());

describe("login — failed attempt lockout", () => {
  it("increments failedLoginAttempts on wrong password and returns {success:false, message}", async () => {
    (prisma.mobileUser.findFirst as any).mockResolvedValue(baseUser);
    (bcrypt.compare as any).mockResolvedValue(false);

    const result = await authResolvers.Mutation.login(undefined, {
      input: {
        username: "testuser",
        password: "wrongpassword",
        context: "MOBILE_BANKING",
        deviceId: "device-1",
        deviceName: "Test Device",
      },
    });

    expect(result).toMatchObject({
      success: false,
      message: "Invalid credentials",
      token: null,
      user: null,
      devicePending: false,
      requiresVerification: false,
    });

    expect(prisma.mobileUser.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1 },
        data: expect.objectContaining({ failedLoginAttempts: 1 }),
      })
    );
  });

  it("blocks the account after 3 failed attempts and returns {success:false, message}", async () => {
    (prisma.mobileUser.findFirst as any).mockResolvedValue({
      ...baseUser,
      failedLoginAttempts: 2,
    });
    (bcrypt.compare as any).mockResolvedValue(false);

    const result = await authResolvers.Mutation.login(undefined, {
      input: {
        username: "testuser",
        password: "wrongpassword",
        context: "MOBILE_BANKING",
        deviceId: "device-1",
        deviceName: "Test Device",
      },
    });

    expect(result).toMatchObject({
      success: false,
      message: "Your account has been blocked after too many failed login attempts. Please contact support for assistance.",
      token: null,
      user: null,
      devicePending: false,
      requiresVerification: false,
    });

    expect(prisma.mobileUser.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1 },
        data: expect.objectContaining({
          failedLoginAttempts: 3,
          isBlocked: true,
          blockReason: "Account blocked after too many failed login attempts",
        }),
      })
    );
  });

  it("resets failedLoginAttempts on successful login", async () => {
    (prisma.mobileUser.findFirst as any).mockResolvedValue({
      ...baseUser,
      failedLoginAttempts: 2,
    });
    (bcrypt.compare as any).mockResolvedValue(true);
    (prisma.mobileDevice.findFirst as any).mockResolvedValue({
      id: 1,
      deviceId: "device-1",
      isActive: true,
      isDenied: false,
      loginCount: 0,
    });

    const result = await authResolvers.Mutation.login(undefined, {
      input: {
        username: "testuser",
        password: "correctpassword",
        context: "MOBILE_BANKING",
        deviceId: "device-1",
        deviceName: "Test Device",
      },
    });

    expect(result.success).toBe(true);
    expect(prisma.mobileUser.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1 },
        data: expect.objectContaining({ failedLoginAttempts: 0 }),
      })
    );
  });
});

describe("updateMobilePasswordWithHistory", () => {
  beforeEach(() => {
    vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) =>
      fn(prisma)
    );
  });

  it("saves new password and stores current password in history", async () => {
    vi.mocked(prisma.mobileUser.findUnique).mockResolvedValue({
      id: 1,
      passwordHash: "old-hash",
    } as any);
    vi.mocked(prisma.mobileUserPasswordHistory.findMany)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    vi.mocked(bcrypt.compare as any).mockResolvedValue(false);
    vi.mocked(bcrypt.hash as any).mockResolvedValue("new-hash");
    vi.mocked(prisma.mobileUserPasswordHistory.create).mockResolvedValue({} as any);
    vi.mocked(prisma.mobileUser.update).mockResolvedValue({} as any);

    await updateMobilePasswordWithHistory(1, "newSecurePass123");

    expect(prisma.mobileUserPasswordHistory.create).toHaveBeenCalledWith({
      data: { userId: 1, passwordHash: "old-hash" },
    });
    expect(prisma.mobileUser.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: expect.objectContaining({ passwordHash: "new-hash", failedLoginAttempts: 0 }),
    });
  });

  it("throws PasswordReuseError when new password matches current", async () => {
    vi.mocked(prisma.mobileUser.findUnique).mockResolvedValue({
      id: 1,
      passwordHash: "current-hash",
    } as any);
    vi.mocked(prisma.mobileUserPasswordHistory.findMany).mockResolvedValueOnce([]);
    vi.mocked(bcrypt.compare as any).mockResolvedValue(true);

    await expect(updateMobilePasswordWithHistory(1, " reused")).rejects.toThrow(
      PasswordReuseError
    );
    expect(prisma.mobileUser.update).not.toHaveBeenCalled();
  });

  it("throws PasswordReuseError when new password matches history", async () => {
    vi.mocked(prisma.mobileUser.findUnique).mockResolvedValue({
      id: 1,
      passwordHash: "current-hash",
    } as any);
    vi.mocked(prisma.mobileUserPasswordHistory.findMany).mockResolvedValueOnce([
      { passwordHash: "old1" },
      { passwordHash: "old2" },
    ] as any);
    vi.mocked(bcrypt.compare as any)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    await expect(updateMobilePasswordWithHistory(1, " reused")).rejects.toThrow(
      PasswordReuseError
    );
  });
});
