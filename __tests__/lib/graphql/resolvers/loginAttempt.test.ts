import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    deviceLoginAttempt: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
}));

import { prisma } from "@/lib/db/prisma";
import { loginAttemptResolvers } from "@/lib/graphql/schema/resolvers/loginAttempt";

const fakeAttempt = {
  id: "1",
  mobileUserId: 1,
  username: "john",
  context: "BANKING",
  deviceId: "device-abc",
  deviceName: "iPhone 14",
  deviceModel: "iPhone14,2",
  deviceOs: "iOS 17",
  ipAddress: "192.168.1.1",
  location: "Nairobi",
  attemptType: "LOGIN",
  status: "SUCCESS",
  failureReason: null,
  otpCode: null,
  otpSentTo: null,
  otpAttempts: 0,
  verificationToken: null,
  attemptedAt: new Date("2024-03-01T10:00:00Z"),
  otpSentAt: null,
  otpExpiresAt: null,
  otpVerifiedAt: null,
  mobileUser: { id: 1, username: "john", phoneNumber: "0900000001", customerNumber: "CUS001", context: "BANKING" },
};

describe("loginAttempts", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns paginated data with correct pagination metadata", async () => {
    vi.mocked(prisma.deviceLoginAttempt.findMany).mockResolvedValue([fakeAttempt] as any);
    vi.mocked(prisma.deviceLoginAttempt.count).mockResolvedValue(42);

    const result = await loginAttemptResolvers.Query.loginAttempts(
      undefined, { page: 2, pageSize: 10 }
    );

    expect(result.pagination).toEqual({ page: 2, pageSize: 10, total: 42, totalPages: 5 });
    expect(result.data).toHaveLength(1);
    expect(result.data[0].attemptedAt).toBe("2024-03-01T10:00:00.000Z");
  });

  it("applies search filter on username", async () => {
    vi.mocked(prisma.deviceLoginAttempt.findMany).mockResolvedValue([]);
    vi.mocked(prisma.deviceLoginAttempt.count).mockResolvedValue(0);

    await loginAttemptResolvers.Query.loginAttempts(
      undefined, { page: 1, pageSize: 20, search: "john" }
    );

    expect(prisma.deviceLoginAttempt.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { username: { contains: "john", mode: "insensitive" } },
      })
    );
  });

  it("applies status filter", async () => {
    vi.mocked(prisma.deviceLoginAttempt.findMany).mockResolvedValue([]);
    vi.mocked(prisma.deviceLoginAttempt.count).mockResolvedValue(0);

    await loginAttemptResolvers.Query.loginAttempts(
      undefined, { page: 1, pageSize: 20, status: "FAILED_CREDENTIALS" }
    );

    expect(prisma.deviceLoginAttempt.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: "FAILED_CREDENTIALS" },
      })
    );
  });

  it("skips correctly for page 2", async () => {
    vi.mocked(prisma.deviceLoginAttempt.findMany).mockResolvedValue([]);
    vi.mocked(prisma.deviceLoginAttempt.count).mockResolvedValue(0);

    await loginAttemptResolvers.Query.loginAttempts(
      undefined, { page: 3, pageSize: 15 }
    );

    expect(prisma.deviceLoginAttempt.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 30, take: 15 })
    );
  });

  it("defaults to page 1 and pageSize 20 when args are omitted", async () => {
    vi.mocked(prisma.deviceLoginAttempt.findMany).mockResolvedValue([]);
    vi.mocked(prisma.deviceLoginAttempt.count).mockResolvedValue(0);

    const result = await loginAttemptResolvers.Query.loginAttempts(
      undefined, {}
    );

    expect(prisma.deviceLoginAttempt.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 20 })
    );
    expect(result.pagination).toEqual({ page: 1, pageSize: 20, total: 0, totalPages: 0 });
  });
});
