import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUser: {
      findFirst: vi.fn(),
      update: vi.fn(),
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
    $transaction: vi.fn(async (callback) => callback({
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
  default: { compare: vi.fn() },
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
  secretHash: null,
  allowMultiSession: false,
  createdAt: new Date("2024-01-01"),
  updatedAt: new Date("2024-01-01"),
};

beforeEach(() => vi.clearAllMocks());

describe("login — deregistered user rejection", () => {
  it("rejects login when user is deregistered and returns {success:false, message}", async () => {
    (prisma.mobileUser.findFirst as any).mockResolvedValue({
      ...baseUser,
      isDeregistered: true,
    });

    const result = await authResolvers.Mutation.login(undefined, {
      input: {
        username: "testuser",
        password: "anypassword",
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

    expect(prisma.deviceLoginAttempt.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          mobileUserId: 1,
          status: "FAILED_CREDENTIALS",
          failureReason: "User account is deregistered",
        }),
      })
    );

    // Password should not be verified for deregistered users
    expect(bcrypt.compare).not.toHaveBeenCalled();
  });

  it("allows login when user is active and not deregistered", async () => {
    (prisma.mobileUser.findFirst as any).mockResolvedValue(baseUser);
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
    expect(bcrypt.compare).toHaveBeenCalledWith(
      "correctpassword",
      baseUser.passwordHash
    );
  });
});
