import { describe, it, expect, vi, beforeEach } from "vitest";
import type { LockMetadata } from "@/lib/approval/types";

// Mock the approval modules before importing the loader
vi.mock("@/lib/approval/redis-lock", () => ({
  batchCheckEntityLocks: vi.fn(),
  setEntityLock: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/approval/mongo-store", () => ({
  findPendingRequestsByEntities: vi.fn(),
}));

import { createApprovalLockLoader } from "@/lib/approval/entity-lock-loader";
import { batchCheckEntityLocks, setEntityLock } from "@/lib/approval/redis-lock";
import { findPendingRequestsByEntities } from "@/lib/approval/mongo-store";

const TTL_3600 = 3600;

function makeMeta(entityId: string): LockMetadata {
  return {
    requestId: `req-${entityId}`,
    type: "MOBILE_USER_BLOCK" as any,
    currentLevel: 1,
    requiredLevels: 2,
    requestedBy: { name: "Admin", email: "admin@test.com" },
    payloadHash: "abc123",
    status: "PENDING",
    lockedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + TTL_3600 * 1000).toISOString(),
  };
}

describe("createApprovalLockLoader", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("fires Redis MGET once for all IDs in the batch", async () => {
    vi.mocked(batchCheckEntityLocks).mockResolvedValue(
      new Map([["1", makeMeta("1")], ["2", makeMeta("2")]])
    );

    const loader = createApprovalLockLoader("MobileUser");
    await Promise.all([loader.load("1"), loader.load("2")]);

    expect(batchCheckEntityLocks).toHaveBeenCalledTimes(1);
    expect(batchCheckEntityLocks).toHaveBeenCalledWith("MobileUser", ["1", "2"]);
  });

  it("returns null for unlocked entities", async () => {
    vi.mocked(batchCheckEntityLocks).mockResolvedValue(new Map());
    vi.mocked(findPendingRequestsByEntities).mockResolvedValue([]);

    const loader = createApprovalLockLoader("MobileUser");
    const result = await loader.load("999");

    expect(result).toBeNull();
  });

  it("returns lock data for locked entities", async () => {
    const meta = makeMeta("42");
    vi.mocked(batchCheckEntityLocks).mockResolvedValue(new Map([["42", meta]]));

    const loader = createApprovalLockLoader("MobileUser");
    const result = await loader.load("42");

    expect(result).not.toBeNull();
    expect(result!.requestId).toBe("req-42");
    expect(result!.payloadHash).toBe("abc123");
  });

  it("falls back to MongoDB for cache misses and self-heals Redis", async () => {
    const expiresAt = new Date(Date.now() + 3600_000);
    vi.mocked(batchCheckEntityLocks).mockResolvedValue(new Map()); // Redis cold
    vi.mocked(findPendingRequestsByEntities).mockResolvedValue([
      {
        _id: { toString: () => "req-7" } as any,
        type: "MOBILE_USER_BLOCK" as any,
        currentLevel: 1,
        requiredLevels: 2,
        requestedBy: { name: "Admin", email: "admin@test.com" },
        payloadHash: "hash7",
        targetEntityType: "MobileUser",
        targetEntityId: "7",
        requestedAt: new Date(),
        expiresAt,
        status: "PENDING" as any,
        payload: {},
        requestedById: "1",
        votes: [],
        history: [],
        executedAt: null,
        executionResult: null,
        executionError: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const loader = createApprovalLockLoader("MobileUser");
    const result = await loader.load("7");

    // MongoDB was queried for the missed ID
    expect(findPendingRequestsByEntities).toHaveBeenCalledWith("MobileUser", ["7"]);

    // Redis was healed
    expect(setEntityLock).toHaveBeenCalledTimes(1);
    const [entityType, entityId, metadata] = vi.mocked(setEntityLock).mock.calls[0];
    expect(entityType).toBe("MobileUser");
    expect(entityId).toBe("7");
    expect(metadata.payloadHash).toBe("hash7");

    // Correct result returned
    expect(result!.requestId).toBe("req-7");
  });

  it("returns results in the same order as the input IDs", async () => {
    vi.mocked(batchCheckEntityLocks).mockResolvedValue(
      new Map([["10", makeMeta("10")]]) // only "10" is locked
    );
    vi.mocked(findPendingRequestsByEntities).mockResolvedValue([]);

    const loader = createApprovalLockLoader("MobileUser");
    const [r5, r10, r15] = await Promise.all([
      loader.load("5"),
      loader.load("10"),
      loader.load("15"),
    ]);

    expect(r5).toBeNull();
    expect(r10!.requestId).toBe("req-10");
    expect(r15).toBeNull();
  });
});
