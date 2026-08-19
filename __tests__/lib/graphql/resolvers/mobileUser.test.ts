import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUser: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
}));

vi.mock("@/lib/graphql/auth-guard", () => ({
  requireAdminPermission: vi.fn().mockResolvedValue(undefined),
}));

import { prisma } from "@/lib/db/prisma";
import { mobileUserResolvers } from "@/lib/graphql/schema/resolvers/mobileUser";

const ctx = { user: { id: "1" }, loaders: {} } as any;

describe("mobileUsers", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns paginated mobile users", async () => {
    const fakeUser = {
      id: 1,
      context: "BANKING",
      username: "john",
      phoneNumber: "0900000001",
      customerNumber: "CUS001",
      isActive: true,
      isBlocked: false,
      blockedAt: null,
      blockedBy: null,
      blockReason: null,
      onboardedBy: null,
      createdAt: new Date("2024-01-01"),
      updatedAt: new Date("2024-01-01"),
    };
    vi.mocked(prisma.mobileUser.findMany).mockResolvedValue([fakeUser] as any);
    vi.mocked(prisma.mobileUser.count).mockResolvedValue(1);

    const result = await mobileUserResolvers.Query.mobileUsers(
      undefined, { page: 1, pageSize: 20 }, ctx
    );

    expect(result.pagination).toEqual({ page: 1, pageSize: 20, total: 1, totalPages: 1 });
    expect(result.data[0].username).toBe("john");
  });

  it("returns deregistered fields in response", async () => {
    const fakeUser = {
      id: 1,
      context: "BANKING",
      username: "john",
      phoneNumber: "0900000001",
      customerNumber: "CUS001",
      isActive: false,
      isBlocked: false,
      isDeregistered: true,
      deregisteredAt: new Date("2024-06-01"),
      deregisteredBy: 5,
      blockedAt: null,
      blockedBy: null,
      blockReason: null,
      onboardedBy: null,
      createdAt: new Date("2024-01-01"),
      updatedAt: new Date("2024-01-01"),
    };
    vi.mocked(prisma.mobileUser.findMany).mockResolvedValue([fakeUser] as any);
    vi.mocked(prisma.mobileUser.count).mockResolvedValue(1);

    const result = await mobileUserResolvers.Query.mobileUsers(
      undefined, { page: 1, pageSize: 20 }, ctx
    );

    expect(result.data[0].isDeregistered).toBe(true);
    expect(result.data[0].deregisteredAt).toBe("2024-06-01T00:00:00.000Z");
    expect(result.data[0].deregisteredBy).toBe(5);
  });

  it("filters by DEREGISTERED status", async () => {
    vi.mocked(prisma.mobileUser.findMany).mockResolvedValue([]);
    vi.mocked(prisma.mobileUser.count).mockResolvedValue(0);

    await mobileUserResolvers.Query.mobileUsers(
      undefined, { page: 1, pageSize: 20, status: "DEREGISTERED" }, ctx
    );

    expect(prisma.mobileUser.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          isDeregistered: true,
        }),
      })
    );
  });

  it("excludes deregistered users from ACTIVE filter", async () => {
    vi.mocked(prisma.mobileUser.findMany).mockResolvedValue([]);
    vi.mocked(prisma.mobileUser.count).mockResolvedValue(0);

    await mobileUserResolvers.Query.mobileUsers(
      undefined, { page: 1, pageSize: 20, status: "ACTIVE" }, ctx
    );

    expect(prisma.mobileUser.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          isActive: true,
          isBlocked: false,
          isDeregistered: false,
        }),
      })
    );
  });

  it("excludes deregistered users from INACTIVE filter", async () => {
    vi.mocked(prisma.mobileUser.findMany).mockResolvedValue([]);
    vi.mocked(prisma.mobileUser.count).mockResolvedValue(0);

    await mobileUserResolvers.Query.mobileUsers(
      undefined, { page: 1, pageSize: 20, status: "INACTIVE" }, ctx
    );

    expect(prisma.mobileUser.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          isActive: false,
          isBlocked: false,
          isDeregistered: false,
        }),
      })
    );
  });

  it("excludes deregistered users from BLOCKED filter", async () => {
    vi.mocked(prisma.mobileUser.findMany).mockResolvedValue([]);
    vi.mocked(prisma.mobileUser.count).mockResolvedValue(0);

    await mobileUserResolvers.Query.mobileUsers(
      undefined, { page: 1, pageSize: 20, status: "BLOCKED" }, ctx
    );

    expect(prisma.mobileUser.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          isBlocked: true,
          isDeregistered: false,
        }),
      })
    );
  });

  it("searches on username, phoneNumber, customerNumber", async () => {
    vi.mocked(prisma.mobileUser.findMany).mockResolvedValue([]);
    vi.mocked(prisma.mobileUser.count).mockResolvedValue(0);

    await mobileUserResolvers.Query.mobileUsers(
      undefined, { page: 1, pageSize: 20, search: "john" }, ctx
    );

    expect(prisma.mobileUser.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { username: { contains: "john", mode: "insensitive" } },
            { phoneNumber: { contains: "john", mode: "insensitive" } },
            { customerNumber: { contains: "john", mode: "insensitive" } },
          ],
        },
      })
    );
  });

  it("defaults to page 1 and pageSize 20 when args are omitted", async () => {
    vi.mocked(prisma.mobileUser.findMany).mockResolvedValue([]);
    vi.mocked(prisma.mobileUser.count).mockResolvedValue(0);

    const result = await mobileUserResolvers.Query.mobileUsers(
      undefined, {}, ctx
    );

    expect(prisma.mobileUser.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 20 })
    );
    expect(result.pagination).toEqual({ page: 1, pageSize: 20, total: 0, totalPages: 0 });
  });
});
