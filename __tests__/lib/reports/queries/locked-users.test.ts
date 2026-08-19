import { describe, it, expect, vi, beforeEach } from "vitest";
import { queryLockedUsers } from "@/lib/reports/queries/locked-users";

const mockFindMany = vi.hoisted(() => vi.fn());
const mockCount = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUser: { findMany: mockFindMany, count: mockCount },
    $transaction: vi.fn((args: any[]) => {
      if (Array.isArray(args)) return Promise.all(args);
      return args();
    }),
  },
}));

const mockBlockedUser = {
  id: 1,
  customerNumber: "35042058",
  phoneNumber: "+265998645894",
  isBlocked: true,
  blockedAt: new Date("2026-07-20"),
  blockedBy: 1,
  blockReason: "Too many failed attempts",
  failedLoginAttempts: 5,
  registeredAtBranchId: "branch-1",
  profile: { firstName: "John", lastName: "Doe" },
  registeredAtBranch: { name: "Lilongwe Branch" },
};

beforeEach(() => {
  vi.clearAllMocks();
  mockFindMany.mockResolvedValue([mockBlockedUser]);
  mockCount.mockResolvedValue(1);
});

describe("queryLockedUsers", () => {
  const baseParams = { page: 1, pageSize: 10 };

  it("returns rows and total count", async () => {
    const result = await queryLockedUsers(baseParams);
    expect(result.rows).toHaveLength(1);
    expect(result.total).toBe(1);
  });

  it("maps fields correctly", async () => {
    const result = await queryLockedUsers(baseParams);
    const row = result.rows[0];
    expect(row.profileName).toBe("John Doe");
    expect(row.customerNumber).toBe("35042058");
    expect(row.phoneNumber).toBe("+265998645894");
    expect(row.branch).toBe("Lilongwe Branch");
    expect(row.blockedAt).toEqual(mockBlockedUser.blockedAt);
    expect(row.blockedBy).toBe("1");
    expect(row.blockReason).toBe("Too many failed attempts");
    expect(row.failedLoginAttempts).toBe(5);
  });

  it("passes isBlocked filter", async () => {
    await queryLockedUsers(baseParams);
    const args = mockFindMany.mock.calls[0][0];
    expect(args.where.isBlocked).toBe(true);
  });

  it("filters by date range when provided", async () => {
    const dateFrom = new Date("2026-07-01");
    const dateTo = new Date("2026-07-31");
    await queryLockedUsers({ ...baseParams, dateFrom, dateTo });
    const args = mockFindMany.mock.calls[0][0];
    expect(args.where.blockedAt.gte).toEqual(dateFrom);
    expect(args.where.blockedAt.lte).toEqual(dateTo);
  });

  it("filters by branch when provided", async () => {
    await queryLockedUsers({ ...baseParams, branchId: "branch-1" });
    const args = mockFindMany.mock.calls[0][0];
    expect(args.where.registeredAtBranchId).toBe("branch-1");
  });

  it("omits date filter when not provided", async () => {
    await queryLockedUsers(baseParams);
    const args = mockFindMany.mock.calls[0][0];
    expect(args.where.blockedAt).toBeUndefined();
  });

  it("shows customerNumber as profileName when profile is missing", async () => {
    mockFindMany.mockResolvedValue([{ ...mockBlockedUser, profile: null }]);
    const result = await queryLockedUsers(baseParams);
    expect(result.rows[0].profileName).toBe("35042058");
  });

  it("paginates correctly", async () => {
    await queryLockedUsers({ page: 2, pageSize: 5 });
    const args = mockFindMany.mock.calls[0][0];
    expect(args.skip).toBe(5);
    expect(args.take).toBe(5);
  });
});
