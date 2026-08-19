// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    adminWebUser: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/lib/db/redis", () => ({
  redis: {
    get: vi.fn(),
    setex: vi.fn(),
    del: vi.fn(),
  },
}));

vi.mock("@/lib/db/rls", () => ({
  bypassRLS: vi.fn((op: any) => op()),
}));

import { prisma } from "@/lib/db/prisma";
import { redis } from "@/lib/db/redis";
import { bypassRLS } from "@/lib/db/rls";
import {
  fetchUserDashboardWidgets,
  invalidateDashboardWidgetsCacheForRole,
} from "@/lib/dashboard/widgets-cache";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("fetchUserDashboardWidgets", () => {
  it("returns the cached list from Redis without querying Postgres", async () => {
    vi.mocked(redis.get).mockResolvedValue(JSON.stringify(["activeSessions"]));

    const result = await fetchUserDashboardWidgets(42);

    expect(result).toEqual(["activeSessions"]);
    expect(prisma.adminWebUser.findUnique).not.toHaveBeenCalled();
  });

  it("falls back to Postgres on a cache miss and writes the result back to Redis", async () => {
    vi.mocked(redis.get).mockResolvedValue(null);
    vi.mocked(prisma.adminWebUser.findUnique as any).mockResolvedValue({
      role: { enabledDashboardWidgets: ["transactionVolumeChart"] },
    });

    const result = await fetchUserDashboardWidgets(43);

    expect(result).toEqual(["transactionVolumeChart"]);
    expect(redis.setex).toHaveBeenCalledWith(
      "acl:dashboardWidgets:43",
      60,
      JSON.stringify(["transactionVolumeChart"])
    );
  });

  it("returns an empty array when the admin has no role", async () => {
    vi.mocked(redis.get).mockResolvedValue(null);
    vi.mocked(prisma.adminWebUser.findUnique as any).mockResolvedValue({ role: null });

    const result = await fetchUserDashboardWidgets(44);

    expect(result).toEqual([]);
  });

  it("returns an empty array when the admin does not exist", async () => {
    vi.mocked(redis.get).mockResolvedValue(null);
    vi.mocked(prisma.adminWebUser.findUnique as any).mockResolvedValue(null);

    const result = await fetchUserDashboardWidgets(999);

    expect(result).toEqual([]);
  });

  it("falls back to Postgres when Redis.get throws", async () => {
    vi.mocked(redis.get).mockRejectedValue(new Error("connection refused"));
    vi.mocked(prisma.adminWebUser.findUnique as any).mockResolvedValue({
      role: { enabledDashboardWidgets: ["totalAccounts"] },
    });

    const result = await fetchUserDashboardWidgets(45);

    expect(result).toEqual(["totalAccounts"]);
  });

  it("does not throw when Redis.setex fails on write-through", async () => {
    vi.mocked(redis.get).mockResolvedValue(null);
    vi.mocked(prisma.adminWebUser.findUnique as any).mockResolvedValue({
      role: { enabledDashboardWidgets: ["totalDevices"] },
    });
    vi.mocked(redis.setex).mockRejectedValue(new Error("write failed"));

    await expect(fetchUserDashboardWidgets(46)).resolves.toEqual(["totalDevices"]);
  });
});

describe("invalidateDashboardWidgetsCacheForRole", () => {
  it("deletes the cache entry for every user with that role, bypassing RLS", async () => {
    vi.mocked(prisma.adminWebUser.findMany as any).mockResolvedValue([
      { id: 1 },
      { id: 2 },
    ]);

    await invalidateDashboardWidgetsCacheForRole(7);

    expect(bypassRLS).toHaveBeenCalledTimes(1);
    expect(prisma.adminWebUser.findMany).toHaveBeenCalledWith({
      where: { roleId: 7 },
      select: { id: true },
    });
    expect(redis.del).toHaveBeenCalledWith("acl:dashboardWidgets:1");
    expect(redis.del).toHaveBeenCalledWith("acl:dashboardWidgets:2");
  });

  it("does not throw when a role has no users", async () => {
    vi.mocked(prisma.adminWebUser.findMany as any).mockResolvedValue([]);

    await expect(invalidateDashboardWidgetsCacheForRole(8)).resolves.toBeUndefined();
    expect(redis.del).not.toHaveBeenCalled();
  });

  it("does not throw when redis.del fails for one user", async () => {
    vi.mocked(prisma.adminWebUser.findMany as any).mockResolvedValue([{ id: 1 }, { id: 2 }]);
    vi.mocked(redis.del).mockRejectedValueOnce(new Error("down"));

    await expect(invalidateDashboardWidgetsCacheForRole(9)).resolves.toBeUndefined();
  });
});
