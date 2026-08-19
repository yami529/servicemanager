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
      count: vi.fn(),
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
    $transaction: vi.fn(async (callback) =>
      callback({
        mobileDevice: {
          findFirst: vi.fn().mockResolvedValue(null),
          update: vi.fn(),
          updateMany: vi.fn(),
        },
        deviceSession: {
          updateMany: vi.fn(),
          create: vi.fn(),
        },
      })
    ),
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
  failedLoginAttempts: 0,
  secretHash: null,
  allowMultiSession: true,
  createdAt: new Date("2024-01-01"),
  updatedAt: new Date("2024-01-01"),
};

const baseInput = {
  username: "testuser",
  password: "anypassword",
  context: "MOBILE_BANKING",
  deviceId: "device-1",
  deviceName: "Test Device",
};

beforeEach(() => vi.clearAllMocks());

describe("login — expected failures return {success:false, message}", () => {
  it("returns {success:false, message} when user is not found", async () => {
    vi.mocked(prisma.mobileUser.findFirst).mockResolvedValue(null);

    const result = await authResolvers.Mutation.login(undefined, { input: baseInput });

    expect(result).toMatchObject({
      success: false,
      message: "Invalid credentials",
      token: null,
      user: null,
      devicePending: false,
      requiresVerification: false,
    });
  });

  it("returns {success:false, message} when user has no password", async () => {
    vi.mocked(prisma.mobileUser.findFirst).mockResolvedValue({
      ...baseUser,
      passwordHash: null,
    } as any);

    const result = await authResolvers.Mutation.login(undefined, { input: baseInput });

    expect(result).toMatchObject({
      success: false,
      message: "Invalid credentials",
      token: null,
      user: null,
      devicePending: false,
      requiresVerification: false,
    });
  });

  it("returns {success:false, message} when user is blocked", async () => {
    vi.mocked(prisma.mobileUser.findFirst).mockResolvedValue({
      ...baseUser,
      isBlocked: true,
    } as any);

    const result = await authResolvers.Mutation.login(undefined, { input: baseInput });

    expect(result).toMatchObject({
      success: false,
      message: "Your account has been blocked. Please contact support for assistance.",
      token: null,
      user: null,
      devicePending: false,
      requiresVerification: false,
    });
  });

  it("returns {success:false, message} when user is inactive", async () => {
    vi.mocked(prisma.mobileUser.findFirst).mockResolvedValue({
      ...baseUser,
      isActive: false,
    } as any);

    const result = await authResolvers.Mutation.login(undefined, { input: baseInput });

    expect(result).toMatchObject({
      success: false,
      message: "Invalid credentials",
      token: null,
      user: null,
      devicePending: false,
      requiresVerification: false,
    });
  });

  it("returns {success:false, message} when device is denied", async () => {
    vi.mocked(prisma.mobileUser.findFirst).mockResolvedValue(baseUser as any);
    vi.mocked(bcrypt.compare as any).mockResolvedValue(true);
    vi.mocked(prisma.mobileDevice.findFirst).mockResolvedValue({
      id: 1,
      deviceId: "device-1",
      isActive: true,
      isDenied: true,
      loginCount: 1,
    } as any);

    const result = await authResolvers.Mutation.login(undefined, { input: baseInput });

    expect(result).toMatchObject({
      success: false,
      message: "This device has been denied access. Please contact support if you believe this is an error.",
      token: null,
      user: null,
      devicePending: false,
      requiresVerification: false,
    });
  });

  it("returns {success:false, message} when multi-device sessions are disabled", async () => {
    vi.mocked(prisma.mobileUser.findFirst).mockResolvedValue({
      ...baseUser,
      allowMultiSession: false,
    } as any);
    vi.mocked(bcrypt.compare as any).mockResolvedValue(true);
    vi.mocked(prisma.mobileDevice.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.mobileDevice.count).mockResolvedValue(1);

    const result = await authResolvers.Mutation.login(undefined, { input: baseInput });

    expect(result).toMatchObject({
      success: false,
      message: "Multi-device sessions are disabled. Please enable it from your existing device or contact support.",
      token: null,
      user: null,
      devicePending: false,
      requiresVerification: false,
    });
  });
});
