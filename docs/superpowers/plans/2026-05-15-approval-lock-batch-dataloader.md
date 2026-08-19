# Approval Lock — Batch DataLoader + Payload Hash Verification

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace per-row individual lock queries with a DataLoader that batches all entity IDs on a page into one Redis MGET + one MongoDB `$in`, expose `approvalLock` on every entity GraphQL type, verify payload integrity before execution, and emit one table-level subscription instead of N per-row subscriptions.

**Architecture:** A `DataLoader<string, EntityLockData | null>` is created per entity type per GraphQL request (lazy Map in the existing `createDataLoaders` factory). Redis is the fast path; MongoDB is the self-healing fallback. At execution time, a SHA-256 re-hash of the stored payload blocks tampered requests before they reach any dispatcher.

**Tech Stack:** Node.js 20, TypeScript, Apollo Server (GraphQL Yoga), DataLoader 2.x, ioredis, MongoDB driver 6.x, graphql-redis-subscriptions, Vitest, Next.js 15.

**Spec:** `docs/superpowers/specs/2026-05-15-approval-lock-batch-dataloader-design.md`

---

## File Map

| Action | Path | Responsibility |
|---|---|---|
| **Modify** | `lib/approval/types.ts` | Extend `LockMetadata` with `payloadHash`, `lockedAt`, `expiresAt` |
| **Create** | `lib/approval/verify-payload.ts` | Pure `verifyPayloadHash(request)` function |
| **Create** | `lib/approval/entity-lock-loader.ts` | DataLoader factory + `EntityLockData` type |
| **Modify** | `lib/approval/redis-lock.ts` | Include new fields in `setEntityLock` + `rebuildLocksFromPendingRequests` |
| **Modify** | `lib/approval/service.ts` | Add hash verification gate in `executeFullyApprovedRequest` |
| **Modify** | `lib/graphql/pubsub.ts` | Add `ENTITY_TYPE_LOCKS_UPDATED` event key |
| **Modify** | `lib/graphql/dataloaders/index.ts` | Add `approvalLockLoaders` Map + `getApprovalLockLoader` helper |
| **Modify** | `lib/graphql/schema/typeDefs/approvals.ts` | Add `EntityLock`, `EntityLockEvent` types + `entityTypeLocksUpdated` subscription |
| **Modify** | `lib/graphql/schema/resolvers/approvals.ts` | Add `entityTypeLocksUpdated` subscription resolver; publish event at all lock mutations |
| **Modify** | `lib/graphql/schema/typeDefs/mobileUser.ts` | Add `approvalLock: EntityLock` to `MobileUser` type |
| **Modify** | `lib/graphql/schema/resolvers/mobileUser.ts` | Add `MobileUser.approvalLock` field resolver |
| **Modify** | `lib/graphql/schema/typeDefs/{admin,role,workflow,...}.ts` | Add `approvalLock: EntityLock` to remaining entity types |
| **Modify** | `lib/graphql/schema/resolvers/{admin,role,workflow,...}.ts` | Add `approvalLock` field resolver per entity type |
| **Create** | `components/approvals/approval-lock-badge.tsx` | Badge component driven by data prop (no hook, for table rows) |
| **Modify** | `components/users/users-table.tsx` | Add `approvalLock` to query; subscribe at table level; use `ApprovalLockBadge` |
| **Create** | `scripts/stress-test-approval-locks.ts` | Benchmark batch DataLoader vs N serial queries |
| **Create** | `__tests__/lib/approval/verify-payload.test.ts` | Tests for hash verification |
| **Create** | `__tests__/lib/approval/entity-lock-loader.test.ts` | Tests for DataLoader batching + self-heal |

---

## Task 1: Extend `LockMetadata` in `types.ts`

**Files:**
- Modify: `lib/approval/types.ts:178-185`

- [ ] **Step 1: Update `LockMetadata` interface**

Replace the existing `LockMetadata` interface (lines 178–185):

```typescript
export interface LockMetadata {
  requestId: string;
  type: ApprovalRequestType;
  currentLevel: number;
  requiredLevels: number;
  requestedBy: { name: string | null; email: string };
  payloadHash: string;
  status: "PENDING";
  lockedAt: string;   // ISO 8601 — when the lock was acquired
  expiresAt: string;  // ISO 8601 — when the approval request expires
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager/admin
npx tsc --noEmit 2>&1 | grep -E "types\.ts|LockMetadata" | head -20
```

Expected: errors for call sites that construct `LockMetadata` without the new fields (will fix in Tasks 4–5).

- [ ] **Step 3: Commit**

```bash
git add lib/approval/types.ts
git commit -m "feat(approval): extend LockMetadata with payloadHash, lockedAt, expiresAt"
```

---

## Task 2: TDD — `verifyPayloadHash`

**Files:**
- Create: `lib/approval/verify-payload.ts`
- Create: `__tests__/lib/approval/verify-payload.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `__tests__/lib/approval/verify-payload.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import crypto from "crypto";
import { verifyPayloadHash } from "@/lib/approval/verify-payload";
import type { ApprovalRequest } from "@/lib/approval/types";

function hash(payload: unknown): string {
  return crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

function makeRequest(overrides: Partial<ApprovalRequest> = {}): ApprovalRequest {
  const payload = { userId: "42", reason: "test" };
  return {
    _id: {} as any,
    type: "MOBILE_USER_BLOCK" as any,
    status: "FULLY_APPROVED" as any,
    targetEntityType: "MobileUser",
    targetEntityId: "42",
    payload,
    payloadHash: hash(payload),
    requestedById: "1",
    requestedBy: { name: "Admin", email: "admin@test.com" },
    requestedAt: new Date(),
    currentLevel: 1,
    requiredLevels: 1,
    expiresAt: new Date(Date.now() + 3600_000),
    votes: [],
    history: [],
    executedAt: null,
    executionResult: null,
    executionError: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe("verifyPayloadHash", () => {
  it("does not throw when payload hash matches", () => {
    const request = makeRequest();
    expect(() => verifyPayloadHash(request)).not.toThrow();
  });

  it("throws PAYLOAD_TAMPERED when payload has been modified", () => {
    const request = makeRequest();
    // Simulate a direct DB edit of the payload after the hash was stored
    (request as any).payload = { userId: "42", reason: "TAMPERED" };
    expect(() => verifyPayloadHash(request)).toThrowError("PAYLOAD_TAMPERED");
  });

  it("throws PAYLOAD_TAMPERED when payloadHash is wrong", () => {
    const request = makeRequest({ payloadHash: "deadbeef" });
    expect(() => verifyPayloadHash(request)).toThrowError("PAYLOAD_TAMPERED");
  });

  it("includes both hashes in the error message for audit", () => {
    const request = makeRequest({ payloadHash: "deadbeef" });
    try {
      verifyPayloadHash(request);
      expect.fail("should have thrown");
    } catch (err: any) {
      expect(err.message).toContain("deadbeef");
    }
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run __tests__/lib/approval/verify-payload.test.ts 2>&1 | tail -10
```

Expected: `FAIL — Cannot find module '@/lib/approval/verify-payload'`

- [ ] **Step 3: Implement `verifyPayloadHash`**

Create `lib/approval/verify-payload.ts`:

```typescript
import crypto from "crypto";
import { GraphQLError } from "graphql";
import type { ApprovalRequest } from "./types";

export function verifyPayloadHash(request: ApprovalRequest): void {
  const currentHash = crypto
    .createHash("sha256")
    .update(JSON.stringify(request.payload))
    .digest("hex");

  if (currentHash !== request.payloadHash) {
    throw new GraphQLError(
      `PAYLOAD_TAMPERED: hash mismatch on request ${request._id}. ` +
        `stored=${request.payloadHash} current=${currentHash}`,
      { extensions: { code: "PAYLOAD_TAMPERED" } }
    );
  }
}
```

- [ ] **Step 4: Run tests and confirm they pass**

```bash
npx vitest run __tests__/lib/approval/verify-payload.test.ts 2>&1 | tail -10
```

Expected: `4 passed`

- [ ] **Step 5: Commit**

```bash
git add lib/approval/verify-payload.ts __tests__/lib/approval/verify-payload.test.ts
git commit -m "feat(approval): add verifyPayloadHash — blocks tampered payloads before execution"
```

---

## Task 3: TDD — `entity-lock-loader.ts` DataLoader

**Files:**
- Create: `lib/approval/entity-lock-loader.ts`
- Create: `__tests__/lib/approval/entity-lock-loader.test.ts`

- [ ] **Step 1: Write failing tests**

Create `__tests__/lib/approval/entity-lock-loader.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { LockMetadata } from "@/lib/approval/types";

// Mock the approval modules before importing the loader
vi.mock("@/lib/approval/redis-lock", () => ({
  batchCheckEntityLocks: vi.fn(),
  setEntityLock: vi.fn(),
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
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run __tests__/lib/approval/entity-lock-loader.test.ts 2>&1 | tail -10
```

Expected: `FAIL — Cannot find module '@/lib/approval/entity-lock-loader'`

- [ ] **Step 3: Implement `entity-lock-loader.ts`**

Create `lib/approval/entity-lock-loader.ts`:

```typescript
import DataLoader from "dataloader";
import { batchCheckEntityLocks, setEntityLock } from "./redis-lock";
import { findPendingRequestsByEntities } from "./mongo-store";
import type { LockMetadata, ApprovalRequestType } from "./types";

export interface EntityLockData {
  requestId: string;
  type: string;
  status: string;
  currentLevel: number;
  requiredLevels: number;
  payloadHash: string;
  requestedBy: { name: string | null; email: string };
  lockedAt: string;
  expiresAt: string;
}

function metaToEntityLock(meta: LockMetadata): EntityLockData {
  return {
    requestId: meta.requestId,
    type: meta.type,
    status: meta.status,
    currentLevel: meta.currentLevel,
    requiredLevels: meta.requiredLevels,
    payloadHash: meta.payloadHash,
    requestedBy: meta.requestedBy,
    lockedAt: meta.lockedAt,
    expiresAt: meta.expiresAt,
  };
}

export function createApprovalLockLoader(
  entityType: string
): DataLoader<string, EntityLockData | null> {
  return new DataLoader<string, EntityLockData | null>(
    async (entityIds: readonly string[]) => {
      const ids = [...entityIds];

      // Fast path: batch Redis MGET
      const redisLocks = await batchCheckEntityLocks(entityType, ids);

      // Find IDs that missed Redis
      const missedIds = ids.filter((id) => !redisLocks.has(id));

      // MongoDB fallback + self-heal Redis for each miss
      if (missedIds.length > 0) {
        const mongoRequests = await findPendingRequestsByEntities(entityType, missedIds);

        for (const req of mongoRequests) {
          const id = req.targetEntityId!;
          const metadata: LockMetadata = {
            requestId: req._id.toString(),
            type: req.type as ApprovalRequestType,
            currentLevel: req.currentLevel,
            requiredLevels: req.requiredLevels,
            requestedBy: req.requestedBy,
            payloadHash: req.payloadHash,
            status: "PENDING",
            lockedAt: req.requestedAt.toISOString(),
            expiresAt: req.expiresAt.toISOString(),
          };

          redisLocks.set(id, metadata);

          const ttlSeconds = Math.max(
            1,
            Math.floor((req.expiresAt.getTime() - Date.now()) / 1000)
          );
          // Best-effort self-heal — do not await to avoid blocking the batch
          setEntityLock(entityType, id, metadata, ttlSeconds).catch(() => {});
        }
      }

      // Return results in the same order as input IDs
      return ids.map((id) => {
        const meta = redisLocks.get(id);
        return meta ? metaToEntityLock(meta) : null;
      });
    },
    { maxBatchSize: 100 }
  );
}
```

- [ ] **Step 4: Run tests and confirm they pass**

```bash
npx vitest run __tests__/lib/approval/entity-lock-loader.test.ts 2>&1 | tail -10
```

Expected: `5 passed`

- [ ] **Step 5: Commit**

```bash
git add lib/approval/entity-lock-loader.ts __tests__/lib/approval/entity-lock-loader.test.ts
git commit -m "feat(approval): add EntityLockDataLoader — batch Redis MGET with MongoDB self-heal fallback"
```

---

## Task 4: Add `approvalLockLoaders` to DataLoader factory

**Files:**
- Modify: `lib/graphql/dataloaders/index.ts`

- [ ] **Step 1: Add the import, interface field, and helper**

Add to the top of `lib/graphql/dataloaders/index.ts`:

```typescript
import { createApprovalLockLoader, type EntityLockData } from "@/lib/approval/entity-lock-loader";
```

Add `approvalLockLoaders` to the `GraphQLDataLoaders` interface (after the last existing field):

```typescript
export interface GraphQLDataLoaders {
  accountByNumber: DataLoader<string, MobileUserAccount | null>;
  profileByUserId: DataLoader<number, MobileUserProfile | null>;
  primaryAccountByUserId: DataLoader<number, MobileUserAccount | null>;
  adminUserById: DataLoader<number, AdminWebUser | null>;
  accountsByUserId: DataLoader<number, MobileUserAccount[]>;
  kycWithWalletTierByUserId: DataLoader<number, (MobileUserKYC & { walletTier: WalletTier | null }) | null>;
  approvalLockLoaders: Map<string, DataLoader<string, EntityLockData | null>>;
}
```

Add the `approvalLockLoaders` field to the object returned by `createDataLoaders()` (at the end):

```typescript
    // ── approvalLockLoaders (lazy, one DataLoader per entity type) ────────────
    approvalLockLoaders: new Map<string, DataLoader<string, EntityLockData | null>>(),
```

Add the helper function after `createDataLoaders`:

```typescript
/**
 * Returns (or lazily creates) the approval lock DataLoader for a given entity type.
 * Call this from field resolvers: getApprovalLockLoader(context.loaders, "MobileUser").load(id)
 */
export function getApprovalLockLoader(
  loaders: GraphQLDataLoaders,
  entityType: string
): DataLoader<string, EntityLockData | null> {
  if (!loaders.approvalLockLoaders.has(entityType)) {
    loaders.approvalLockLoaders.set(entityType, createApprovalLockLoader(entityType));
  }
  return loaders.approvalLockLoaders.get(entityType)!;
}
```

- [ ] **Step 2: Run existing DataLoader tests to confirm nothing broke**

```bash
npx vitest run __tests__/lib/graphql/dataloaders.test.ts 2>&1 | tail -10
```

Expected: all existing tests still pass.

- [ ] **Step 3: Commit**

```bash
git add lib/graphql/dataloaders/index.ts
git commit -m "feat(approval): add approvalLockLoaders Map + getApprovalLockLoader helper to DataLoader factory"
```

---

## Task 5: Update `redis-lock.ts` — populate new `LockMetadata` fields

**Files:**
- Modify: `lib/approval/redis-lock.ts:278-314` (rebuildLocksFromPendingRequests)

The `setEntityLock` signature already takes a `LockMetadata` object — the TypeScript errors from Task 1 will point to call sites in `service.ts` (Task 6) and `redis-lock.ts` (below). Fix the rebuild function here.

- [ ] **Step 1: Update `rebuildLocksFromPendingRequests` parameter type and body**

The function currently accepts requests without `payloadHash` or `requestedAt`. Add those fields to the input type and use them when constructing `LockMetadata`:

```typescript
export async function rebuildLocksFromPendingRequests(
  requests: Array<{
    _id: string;
    type: string;
    currentLevel: number;
    requiredLevels: number;
    requestedBy: { name: string | null; email: string };
    targetEntityType: string | null;
    targetEntityId: string | null;
    payloadHash: string;      // ← NEW
    requestedAt: Date;        // ← NEW
    expiresAt: Date;
  }>
): Promise<void> {
  const pipeline = redis.pipeline();

  for (const req of requests) {
    if (req.targetEntityType && req.targetEntityId) {
      const key = buildLockKey(req.targetEntityType, req.targetEntityId);
      const ttl = Math.max(1, Math.floor((req.expiresAt.getTime() - Date.now()) / 1000));
      const metadata: LockMetadata = {
        requestId: req._id.toString(),
        type: req.type as any,
        currentLevel: req.currentLevel,
        requiredLevels: req.requiredLevels,
        requestedBy: req.requestedBy,
        payloadHash: req.payloadHash,     // ← NEW
        status: "PENDING",
        lockedAt: req.requestedAt.toISOString(),  // ← NEW
        expiresAt: req.expiresAt.toISOString(),   // ← NEW
      };
      pipeline.set(key, JSON.stringify(metadata), "EX", ttl);
    }
  }

  try {
    await pipeline.exec();
    console.log(`✅ Rebuilt ${requests.length} Redis approval locks`);
  } catch (error) {
    console.error("❌ Failed to rebuild Redis locks:", error);
  }
}
```

- [ ] **Step 2: Fix the call site of `rebuildLocksFromPendingRequests` in the Redis sync background service**

Find the caller:

```bash
grep -rn "rebuildLocksFromPendingRequests" /subsystem/home/jimmykamanga/Documents/Play/service_manager/admin/lib --include="*.ts"
```

Open that file and confirm the query that populates the `requests` array includes `payloadHash` and `requestedAt`. Add those fields to the MongoDB projection if missing. The full `ApprovalRequest` document includes both fields, so if the query uses `.toArray()` with no projection, no change is needed.

- [ ] **Step 3: Verify TypeScript compiles for this file**

```bash
npx tsc --noEmit 2>&1 | grep "redis-lock" | head -10
```

Expected: no errors in `redis-lock.ts`.

- [ ] **Step 4: Commit**

```bash
git add lib/approval/redis-lock.ts
git commit -m "feat(approval): include payloadHash, lockedAt, expiresAt in Redis lock rebuild"
```

---

## Task 6: Add payload hash verification gate in `service.ts`

**Files:**
- Modify: `lib/approval/service.ts:355-407` (executeFullyApprovedRequest)

- [ ] **Step 1: Write the failing test**

Create `__tests__/lib/approval/service-hash-gate.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import crypto from "crypto";

vi.mock("@/lib/approval/mongo-store", () => ({
  findApprovalRequestById: vi.fn(),
  castVote: vi.fn(),
  updateRequestStatus: vi.fn(),
  markRequestExecuted: vi.fn(),
  markRequestFailed: vi.fn(),
  findPendingRequestByEntity: vi.fn(),
}));
vi.mock("@/lib/approval/redis-lock", () => ({
  setEntityLock: vi.fn(),
  updateEntityLockLevel: vi.fn(),
  releaseEntityLock: vi.fn(),
  releaseAllLocksForRequest: vi.fn(),
  incrementPendingCount: vi.fn(),
  decrementPendingCount: vi.fn(),
  incrementAwaitingCount: vi.fn(),
  decrementAwaitingCount: vi.fn(),
}));
vi.mock("@/lib/approval/dispatcher", () => ({
  executeApprovalRequest: vi.fn().mockResolvedValue({ success: true }),
}));
vi.mock("@/lib/approval/config", () => ({
  getApprovalConfig: vi.fn().mockResolvedValue({
    requiredLevels: 1,
    expiryHours: 24,
    isActive: true,
  }),
}));
vi.mock("@/lib/audit/audit-logger", () => ({
  auditLogger: { log: vi.fn() },
}));
vi.mock("@/lib/approval/validators", () => ({
  validateCanVote: vi.fn(),
  validateVoteLevel: vi.fn(),
  getNextLevel: vi.fn().mockReturnValue(1),
  isFullyApprovedAfterVote: vi.fn().mockReturnValue(true),
}));

import {
  castVote,
  markRequestExecuted,
  markRequestFailed,
  findApprovalRequestById,
} from "@/lib/approval/mongo-store";
import { executeApprovalRequest } from "@/lib/approval/dispatcher";
import { approveRequest } from "@/lib/approval/service";
import type { ApprovalRequest } from "@/lib/approval/types";

function hash(p: unknown) {
  return crypto.createHash("sha256").update(JSON.stringify(p)).digest("hex");
}

function fakeRequest(payload: unknown): ApprovalRequest {
  return {
    _id: { toString: () => "req1" } as any,
    type: "MOBILE_USER_BLOCK" as any,
    status: "PENDING" as any,
    targetEntityType: "MobileUser",
    targetEntityId: "42",
    payload,
    payloadHash: hash(payload),
    requestedById: "maker1",
    requestedBy: { name: "Maker", email: "maker@test.com" },
    requestedAt: new Date(),
    currentLevel: 0,
    requiredLevels: 1,
    expiresAt: new Date(Date.now() + 3600_000),
    votes: [],
    history: [],
    executedAt: null,
    executionResult: null,
    executionError: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe("approveRequest — payload hash gate", () => {
  beforeEach(() => vi.clearAllMocks());

  it("executes normally when payload hash matches", async () => {
    const payload = { userId: "42", reason: "test" };
    const req = fakeRequest(payload);
    vi.mocked(findApprovalRequestById).mockResolvedValue(req);
    vi.mocked(castVote).mockResolvedValue({ ...req, currentLevel: 1 });
    vi.mocked(markRequestExecuted).mockResolvedValue({ ...req, status: "FULLY_APPROVED" as any });

    await approveRequest({
      requestId: "req1",
      approverId: "approver1",
      approver: { name: "Approver", email: "approver@test.com" },
      approverHasPermission: true,
    });

    expect(executeApprovalRequest).toHaveBeenCalledOnce();
    expect(markRequestFailed).not.toHaveBeenCalled();
  });

  it("does not execute and marks FAILED when payload has been tampered", async () => {
    const payload = { userId: "42", reason: "original" };
    const req = fakeRequest(payload);
    // Simulate direct DB edit — payload changed but hash not updated
    (req as any).payload = { userId: "42", reason: "TAMPERED" };

    vi.mocked(findApprovalRequestById).mockResolvedValue(req);
    vi.mocked(castVote).mockResolvedValue({ ...req, currentLevel: 1 });
    vi.mocked(markRequestFailed).mockResolvedValue({ ...req, status: "FAILED" as any });

    await approveRequest({
      requestId: "req1",
      approverId: "approver1",
      approver: { name: "Approver", email: "approver@test.com" },
      approverHasPermission: true,
    });

    expect(executeApprovalRequest).not.toHaveBeenCalled();
    expect(markRequestFailed).toHaveBeenCalledOnce();
    const errorArg = vi.mocked(markRequestFailed).mock.calls[0][1];
    expect(errorArg).toContain("PAYLOAD_TAMPERED");
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npx vitest run __tests__/lib/approval/service-hash-gate.test.ts 2>&1 | tail -15
```

Expected: the tamper test fails because the gate doesn't exist yet.

- [ ] **Step 3: Add the hash verification gate to `executeFullyApprovedRequest` in `service.ts`**

Add the import at the top of `lib/approval/service.ts`:

```typescript
import { verifyPayloadHash } from "./verify-payload";
```

At the start of `executeFullyApprovedRequest`, before the `try` block that calls `executeApprovalRequest`, add:

```typescript
async function executeFullyApprovedRequest(
  request: ApprovalRequest,
  finalApproverId: string
): Promise<ApprovalRequest> {
  let executionResult: unknown = null;
  let executionError: string | null = null;

  // Verify payload integrity before dispatching
  try {
    verifyPayloadHash(request);
  } catch (hashError) {
    const error = hashError instanceof Error ? hashError.message : "PAYLOAD_TAMPERED: unknown";
    const failed = await markRequestFailed(request._id.toString(), error);

    await releaseAllLocksForRequest(request.targetEntityType, request.targetEntityId);
    await decrementPendingCount(request.requestedById);

    auditLogger.log({
      eventType: AuditEventType.APPROVAL_EXECUTED,
      userId: finalApproverId as unknown as number,
      userType: AuditUserType.ADMIN,
      action: "EXECUTE",
      entityType: request.type,
      entityId: request._id.toString(),
      status: AuditStatus.FAILURE,
      details: { error, tampered: true },
      source: "admin-panel",
    });

    return failed;
  }

  try {
    executionResult = await executeApprovalRequest(request);
  } catch (error) {
    // ... rest unchanged
```

- [ ] **Step 4: Run tests and confirm they pass**

```bash
npx vitest run __tests__/lib/approval/service-hash-gate.test.ts 2>&1 | tail -10
```

Expected: `2 passed`

- [ ] **Step 5: Run all approval tests**

```bash
npx vitest run __tests__/lib/approval/ 2>&1 | tail -15
```

Expected: all tests pass.

- [ ] **Step 6: Fix any remaining TypeScript errors from `LockMetadata` call site in `service.ts`**

In `createRequest`, update the `lockMetadata` construction to include the new fields:

```typescript
const lockMetadata: LockMetadata = {
  requestId: request._id.toString(),
  type: request.type,
  currentLevel: request.currentLevel,
  requiredLevels: request.requiredLevels,
  requestedBy: request.requestedBy,
  payloadHash: request.payloadHash,        // ← NEW
  status: "PENDING",
  lockedAt: request.requestedAt.toISOString(),  // ← NEW
  expiresAt: request.expiresAt.toISOString(),   // ← NEW
};
```

- [ ] **Step 7: Verify TypeScript compiles cleanly**

```bash
npx tsc --noEmit 2>&1 | grep -v "node_modules" | head -20
```

Expected: no errors outside `node_modules`.

- [ ] **Step 8: Commit**

```bash
git add lib/approval/service.ts __tests__/lib/approval/service-hash-gate.test.ts
git commit -m "feat(approval): block tampered payloads before execution — PAYLOAD_TAMPERED gate"
```

---

## Task 7: Add `ENTITY_TYPE_LOCKS_UPDATED` event key

**Files:**
- Modify: `lib/graphql/pubsub.ts`

- [ ] **Step 1: Add the new event**

In `lib/graphql/pubsub.ts`, add to the `EVENTS` object:

```typescript
export const EVENTS = {
  // ... existing events ...
  ENTITY_TYPE_LOCKS_UPDATED: "ENTITY_TYPE_LOCKS_UPDATED",
} as const;
```

- [ ] **Step 2: Commit**

```bash
git add lib/graphql/pubsub.ts
git commit -m "feat(approval): add ENTITY_TYPE_LOCKS_UPDATED pubsub event key"
```

---

## Task 8: Add `EntityLock` typeDefs + `entityTypeLocksUpdated` subscription typedef and resolver

**Files:**
- Modify: `lib/graphql/schema/typeDefs/approvals.ts`
- Modify: `lib/graphql/schema/resolvers/approvals.ts`

- [ ] **Step 1: Add `EntityLock` and `EntityLockEvent` types to `approvals.ts` typeDef**

In `lib/graphql/schema/typeDefs/approvals.ts`, add these types after `type ApprovalStats { ... }` and before the `extend type Query` block:

```graphql
  type EntityLock {
    requestId: ID!
    type: String!
    status: String!
    currentLevel: Int!
    requiredLevels: Int!
    payloadHash: String!
    requestedBy: ApprovalRequestUser!
    lockedAt: String!
    expiresAt: String!
  }

  type EntityLockEvent {
    entityId: ID!
    lock: EntityLock
  }
```

- [ ] **Step 2: Add `entityTypeLocksUpdated` to the subscription typeDef**

In the same file, find `extend type Subscription {` (or add it if not present). Add:

```graphql
  extend type Subscription {
    # ... existing subscriptions ...
    entityTypeLocksUpdated(entityType: String!): EntityLockEvent!
  }
```

- [ ] **Step 3: Add the subscription resolver**

In `lib/graphql/schema/resolvers/approvals.ts`, inside the `Subscription` object, add:

```typescript
    entityTypeLocksUpdated: {
      subscribe: (_: unknown, args: { entityType: string }) =>
        pubsub.asyncIterator([
          `${EVENTS.ENTITY_TYPE_LOCKS_UPDATED}:${args.entityType}`,
        ]),
    },
```

- [ ] **Step 4: Publish `ENTITY_TYPE_LOCKS_UPDATED` at all lock mutation points**

In `lib/graphql/schema/resolvers/approvals.ts`, there are four mutation handlers that currently publish `ENTITY_APPROVAL_UPDATED:${entityType}:${entityId}`. After each of those publish calls, add:

```typescript
// After createApprovalRequest — lock was set
if (request.targetEntityType && request.targetEntityId) {
  await pubsub.publish(
    `${EVENTS.ENTITY_TYPE_LOCKS_UPDATED}:${request.targetEntityType}`,
    {
      entityTypeLocksUpdated: {
        entityId: request.targetEntityId,
        lock: {
          requestId: mapped.id,
          type: mapped.type,
          status: mapped.status,
          currentLevel: mapped.currentLevel,
          requiredLevels: mapped.requiredLevels,
          payloadHash: mapped.payloadHash,
          requestedBy: mapped.requestedBy,
          lockedAt: mapped.requestedAt,
          expiresAt: mapped.expiresAt,
        },
      },
    }
  );
}
```

For mutations that **release** the lock (reject, cancel, approve-and-execute), publish with `lock: null`:

```typescript
if (request.targetEntityType && request.targetEntityId) {
  await pubsub.publish(
    `${EVENTS.ENTITY_TYPE_LOCKS_UPDATED}:${request.targetEntityType}`,
    {
      entityTypeLocksUpdated: {
        entityId: request.targetEntityId,
        lock: null,
      },
    }
  );
}
```

Find all four publish sites by searching for `entityApprovalUpdated`:

```bash
grep -n "entityApprovalUpdated" lib/graphql/schema/resolvers/approvals.ts
```

Add the `entityTypeLocksUpdated` publish call directly after each existing `entityApprovalUpdated` publish.

- [ ] **Step 5: Verify TypeScript compiles**

```bash
npx tsc --noEmit 2>&1 | grep -v node_modules | head -20
```

- [ ] **Step 6: Commit**

```bash
git add lib/graphql/schema/typeDefs/approvals.ts lib/graphql/schema/resolvers/approvals.ts
git commit -m "feat(approval): add EntityLock type + entityTypeLocksUpdated subscription"
```

---

## Task 9: Add `approvalLock` field to `MobileUser` — typeDef and resolver

**Files:**
- Modify: `lib/graphql/schema/typeDefs/mobileUser.ts:70`
- Modify: `lib/graphql/schema/resolvers/mobileUser.ts`

- [ ] **Step 1: Add `approvalLock` to the `MobileUser` GraphQL type**

In `lib/graphql/schema/typeDefs/mobileUser.ts`, inside `type MobileUser { ... }` add at the end of the field list:

```graphql
    approvalLock: EntityLock
```

(No `!` — null means the entity is not locked.)

- [ ] **Step 2: Add the field resolver**

In `lib/graphql/schema/resolvers/mobileUser.ts`, inside the `MobileUser` resolver object (already has `accounts`, `profile`, `kyc`, etc.), add:

```typescript
    async approvalLock(
      parent: { id: number },
      _: unknown,
      context: GraphQLContext
    ) {
      const { getApprovalLockLoader } = await import("@/lib/graphql/dataloaders");
      return getApprovalLockLoader(context.loaders, "MobileUser").load(String(parent.id));
    },
```

- [ ] **Step 3: Verify TypeScript compiles**

```bash
npx tsc --noEmit 2>&1 | grep -v node_modules | head -20
```

- [ ] **Step 4: Commit**

```bash
git add lib/graphql/schema/typeDefs/mobileUser.ts lib/graphql/schema/resolvers/mobileUser.ts
git commit -m "feat(approval): add approvalLock field to MobileUser GraphQL type"
```

---

## Task 10: Add `approvalLock` to all remaining entity types

**Files:** All entity typeDef + resolver files listed below.

The pattern is identical to Task 9 for each entity type. The entity type string passed to `getApprovalLockLoader` must exactly match the `targetEntityType` values stored in `approval_requests` (check `lib/approval/service.ts` call sites for the string each feature passes as `targetEntityType`).

- [ ] **Step 1: Add `approvalLock: EntityLock` to each entity typeDef**

For each file, find the `type <Entity> {` block and append `approvalLock: EntityLock`:

| File | Type name | `entityType` string |
|---|---|---|
| `lib/graphql/schema/typeDefs/admin.ts` | `AdminWebUser` | `"AdminWebUser"` |
| `lib/graphql/schema/typeDefs/role.ts` (or where `Role` is defined) | `Role` | `"Role"` |
| `lib/graphql/schema/typeDefs/walletTier.ts` | `WalletTier` | `"WalletTier"` |
| `lib/graphql/schema/typeDefs/bill.ts` | `Biller` | `"Biller"` |
| `lib/graphql/schema/typeDefs/system.ts` (or where `ExchangeRate` is defined) | `ExchangeRate` | `"ExchangeRate"` |
| `lib/graphql/schema/typeDefs/system.ts` | `ExternalBank` | `"ExternalBank"` |
| `lib/graphql/schema/typeDefs/system.ts` | `AccountCategory` | `"AccountCategory"` |
| `lib/graphql/schema/typeDefs/workflow.ts` (or where defined) | `Workflow` | `"Workflow"` |

For any entity type string you are unsure about, run:

```bash
grep -rn "targetEntityType" lib/approval/service.ts lib/graphql/schema/resolvers/ --include="*.ts" | grep "\"Workflow\"\|'Workflow'" | head -5
```

- [ ] **Step 2: Add `approvalLock` field resolver for each entity type**

In each entity resolver file, inside the entity resolver object, add:

```typescript
async approvalLock(parent: { id: string | number }, _: unknown, context: GraphQLContext) {
  const { getApprovalLockLoader } = await import("@/lib/graphql/dataloaders");
  return getApprovalLockLoader(context.loaders, "ENTITY_TYPE_STRING").load(String(parent.id));
},
```

Replace `"ENTITY_TYPE_STRING"` with the string from the table above.

- [ ] **Step 3: Verify TypeScript compiles cleanly**

```bash
npx tsc --noEmit 2>&1 | grep -v node_modules | head -20
```

Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add lib/graphql/schema/typeDefs/ lib/graphql/schema/resolvers/
git commit -m "feat(approval): add approvalLock field to all lockable entity GraphQL types"
```

---

## Task 11: Update `users-table.tsx` — batch lock via query + table-level subscription

**Files:**
- Modify: `components/users/users-table.tsx`
- Create: `components/approvals/approval-lock-badge.tsx`

- [ ] **Step 1: Create data-driven `ApprovalLockBadge` component**

Create `components/approvals/approval-lock-badge.tsx`:

```tsx
"use client";

import { Badge } from "@/components/ui/badge";
import { FileCheck } from "lucide-react";
import { useI18n } from "@/components/providers/i18n-provider";
import { getOperationKey, interpolateTemplate } from "@/lib/approval/operation-labels";

interface EntityLockData {
  requestId: string;
  type: string;
  currentLevel: number;
  requiredLevels: number;
  requestedBy: { name: string | null; email: string };
}

interface ApprovalLockBadgeProps {
  lock: EntityLockData | null | undefined;
}

/**
 * Renders the pending-approval badge from pre-fetched lock data.
 * Use this in table rows where lock state is fetched in batch at the table level.
 * For single-entity detail pages use PendingApprovalBadge instead.
 */
export function ApprovalLockBadge({ lock }: ApprovalLockBadgeProps) {
  const { translate } = useI18n();

  if (!lock) return null;

  const operationKey = getOperationKey(lock.type);
  const operationLabel = translate(`approvals.guard.operations.${operationKey}`);
  const submitter = lock.requestedBy.name || lock.requestedBy.email;

  const badgeText = interpolateTemplate(translate("approvals.guard.pendingBadge"), {
    operation: operationLabel,
    level: String(lock.currentLevel),
    total: String(lock.requiredLevels),
  });

  const tooltipText = interpolateTemplate(translate("approvals.guard.pendingTooltip"), {
    submitter,
  });

  return (
    <Badge
      variant="outline"
      className="bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400 text-xs"
      title={tooltipText}
    >
      <FileCheck className="mr-1 h-3 w-3" />
      {badgeText}
    </Badge>
  );
}
```

- [ ] **Step 2: Add `approvalLock` to `USERS_QUERY` in `users-table.tsx`**

Find `USERS_QUERY` and add `approvalLock` inside the `mobileUsers { ... }` selection:

```graphql
const USERS_QUERY = gql`
  query Users($context: MobileUserContext!) {
    mobileUsers(context: $context) {
      id
      context
      username
      phoneNumber
      customerNumber
      isActive
      createdAt
      isBlocked
      blockReason
      onboardedBy
      onboardedByAdmin {
        id
        name
        email
      }
      approvalLock {
        requestId
        type
        status
        currentLevel
        requiredLevels
        payloadHash
        requestedBy { name email }
        lockedAt
        expiresAt
      }
    }
  }
`;
```

- [ ] **Step 3: Add `ENTITY_TYPE_LOCKS_UPDATED_SUBSCRIPTION` constant**

Below `USERS_QUERY`, add:

```typescript
const ENTITY_TYPE_LOCKS_UPDATED_SUBSCRIPTION = gql`
  subscription EntityTypeLocksUpdated($entityType: String!) {
    entityTypeLocksUpdated(entityType: $entityType) {
      entityId
      lock {
        requestId
        type
        status
        currentLevel
        requiredLevels
        payloadHash
        requestedBy { name email }
        lockedAt
        expiresAt
      }
    }
  }
`;
```

- [ ] **Step 4: Add `approvalLock` to `MobileUserRow` type**

```typescript
type MobileUserRow = {
  id: string;
  context: string;
  username?: string | null;
  phoneNumber?: string | null;
  customerNumber?: string | null;
  isActive: boolean;
  createdAt: string;
  isBlocked: boolean;
  blockReason?: string | null;
  onboardedBy?: number | null;
  onboardedByAdmin?: {
    id: number;
    name: string | null;
    email: string;
  } | null;
  approvalLock?: {
    requestId: string;
    type: string;
    status: string;
    currentLevel: number;
    requiredLevels: number;
    payloadHash: string;
    requestedBy: { name: string | null; email: string };
    lockedAt: string;
    expiresAt: string;
  } | null;
};
```

- [ ] **Step 5: Include `approvalLock` in `mapMobileUsers`**

```typescript
function mapMobileUsers(data: any): MobileUserRow[] {
  return (data?.mobileUsers ?? []).map((user: any) => ({
    id: String(user.id),
    context: user.context,
    username: user.username,
    phoneNumber: user.phoneNumber,
    customerNumber: user.customerNumber,
    isActive: user.isActive,
    createdAt: user.createdAt,
    isBlocked: user.isBlocked,
    blockReason: user.blockReason,
    onboardedBy: user.onboardedBy ?? null,
    onboardedByAdmin: user.onboardedByAdmin ?? null,
    approvalLock: user.approvalLock ?? null,   // ← NEW
  }));
}
```

- [ ] **Step 6: Add table-level subscription inside `UsersTable` component**

In the `UsersTable` function body, after the `useQuery` call, add:

```typescript
import { useSubscription } from "@apollo/client";

// Inside UsersTable:
useSubscription(ENTITY_TYPE_LOCKS_UPDATED_SUBSCRIPTION, {
  variables: { entityType: "MobileUser" },
  onData: () => {
    refetch();
  },
});
```

- [ ] **Step 7: Replace per-row `PendingApprovalBadge` with `ApprovalLockBadge`**

Add the import at the top:

```typescript
import { ApprovalLockBadge } from "@/components/approvals/approval-lock-badge";
```

In the `username` column accessor, replace:

```tsx
<PendingApprovalBadge entityType="MobileUser" entityId={String(row.id)} />
```

with:

```tsx
<ApprovalLockBadge lock={row.approvalLock} />
```

- [ ] **Step 8: Verify TypeScript compiles**

```bash
npx tsc --noEmit 2>&1 | grep -v node_modules | head -20
```

- [ ] **Step 9: Commit**

```bash
git add components/approvals/approval-lock-badge.tsx components/users/users-table.tsx
git commit -m "feat(approval): replace N per-row lock queries with batch DataLoader + table-level subscription in UsersTable"
```

---

## Task 12: Stress test — measure batch DataLoader vs N serial queries

**Files:**
- Create: `scripts/stress-test-approval-locks.ts`

- [ ] **Step 1: Write the stress test script**

Create `scripts/stress-test-approval-locks.ts`:

```typescript
/**
 * Stress test: batch DataLoader vs N serial per-entity lock queries.
 *
 * Run: npx tsx scripts/stress-test-approval-locks.ts
 *
 * Prerequisites: Redis running, MongoDB running, at least some pending approval_requests in DB.
 * Set SEED_COUNT=100 to auto-seed fake locks into Redis for the test.
 */
import Redis from "ioredis";
import { MongoClient } from "mongodb";

const REDIS_HOST = process.env.REDIS_HOST || "localhost";
const REDIS_PORT = parseInt(process.env.REDIS_PORT || "6379");
const MONGO_URI = process.env.MONGODB_URI || "mongodb://localhost:27017";
const MONGO_DB = process.env.MONGODB_DB || "service_manager";
const SEED_COUNT = parseInt(process.env.SEED_COUNT || "100");
const LOCK_PREFIX = "approval:lock:";

async function seed(redis: Redis, count: number): Promise<string[]> {
  const ids: string[] = [];
  const pipeline = redis.pipeline();
  for (let i = 0; i < count; i++) {
    const id = `stress-test-${i}`;
    ids.push(id);
    const key = `${LOCK_PREFIX}MobileUser:${id}`;
    const metadata = {
      requestId: `req-${i}`,
      type: "MOBILE_USER_BLOCK",
      currentLevel: 1,
      requiredLevels: 2,
      requestedBy: { name: "Stress Test", email: "stress@test.com" },
      payloadHash: "deadbeef".repeat(8),
      status: "PENDING",
      lockedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    };
    pipeline.set(key, JSON.stringify(metadata), "EX", 300);
  }
  await pipeline.exec();
  console.log(`  Seeded ${count} locks into Redis.`);
  return ids;
}

async function cleanup(redis: Redis, ids: string[]) {
  const pipeline = redis.pipeline();
  for (const id of ids) {
    pipeline.del(`${LOCK_PREFIX}MobileUser:${id}`);
  }
  await pipeline.exec();
}

async function benchSerial(redis: Redis, ids: string[]): Promise<number> {
  const start = performance.now();
  for (const id of ids) {
    await redis.get(`${LOCK_PREFIX}MobileUser:${id}`);
  }
  return performance.now() - start;
}

async function benchBatchMget(redis: Redis, ids: string[]): Promise<number> {
  const keys = ids.map((id) => `${LOCK_PREFIX}MobileUser:${id}`);
  const start = performance.now();
  await redis.mget(...keys);
  return performance.now() - start;
}

async function benchMongoFallback(
  mongo: MongoClient,
  ids: string[]
): Promise<number> {
  const coll = mongo.db(MONGO_DB).collection("approval_requests");
  const start = performance.now();
  await coll
    .find(
      { targetEntityType: "MobileUser", targetEntityId: { $in: ids }, status: "PENDING" },
      { projection: { _id: 1, targetEntityId: 1, payloadHash: 1, expiresAt: 1 } }
    )
    .toArray();
  return performance.now() - start;
}

function report(label: string, ms: number, count: number) {
  console.log(
    `  ${label.padEnd(40)} ${ms.toFixed(1).padStart(8)} ms   (${(ms / count).toFixed(2)} ms/entity)`
  );
}

async function run() {
  const redis = new Redis({ host: REDIS_HOST, port: REDIS_PORT });
  const mongo = new MongoClient(MONGO_URI);
  await mongo.connect();

  console.log(`\n=== Approval Lock Stress Test (N=${SEED_COUNT}) ===\n`);

  // Seed
  const ids = await seed(redis, SEED_COUNT);

  // Warm up
  await redis.ping();

  // --- Redis serial (old per-row pattern) ---
  const serialMs = await benchSerial(redis, ids);
  report(`Serial GET x${SEED_COUNT} (old per-row)`, serialMs, SEED_COUNT);

  // --- Redis MGET (new batch) ---
  const mgetMs = await benchBatchMget(redis, ids);
  report(`Batch MGET x${SEED_COUNT} (new DataLoader)`, mgetMs, SEED_COUNT);

  // --- Simulate DataLoader with cold Redis (MongoDB fallback) ---
  await cleanup(redis, ids);
  const mongoMs = await benchMongoFallback(mongo, ids);
  report(`MongoDB $in x${SEED_COUNT} (cold Redis fallback)`, mongoMs, SEED_COUNT);

  console.log("\n--- Speedup ---");
  console.log(`  Batch vs Serial: ${(serialMs / mgetMs).toFixed(1)}x faster`);
  console.log(`  Pass threshold: MGET < 5ms? ${mgetMs < 5 ? "✅ YES" : "❌ NO"}`);
  console.log(`  Pass threshold: MongoDB < 30ms? ${mongoMs < 30 ? "✅ YES" : "❌ NO"}`);
  console.log(`  Pass threshold: Serial speedup > 10x? ${serialMs / mgetMs > 10 ? "✅ YES" : "❌ NO"}`);

  // --- Different N values ---
  console.log("\n--- Batch MGET at different scales ---");
  for (const n of [10, 50, 100, 500]) {
    const nIds = await seed(redis, n);
    const t = await benchBatchMget(redis, nIds);
    console.log(`  MGET N=${n}: ${t.toFixed(1)} ms`);
    await cleanup(redis, nIds);
  }

  await redis.quit();
  await mongo.close();
  console.log("\n=== Done ===\n");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 2: Run the stress test**

```bash
cd /subsystem/home/jimmykamanga/Documents/Play/service_manager/admin
SEED_COUNT=100 npx tsx scripts/stress-test-approval-locks.ts
```

Expected output (approximate — numbers will vary by hardware):
```
=== Approval Lock Stress Test (N=100) ===

  Seeded 100 locks into Redis.
  Serial GET x100 (old per-row)             ~500 ms   (5.00 ms/entity)
  Batch MGET x100 (new DataLoader)            ~2 ms   (0.02 ms/entity)
  MongoDB $in x100 (cold Redis fallback)     ~15 ms   (0.15 ms/entity)

--- Speedup ---
  Batch vs Serial: ~250x faster
  Pass threshold: MGET < 5ms? ✅ YES
  Pass threshold: MongoDB < 30ms? ✅ YES
  Pass threshold: Serial speedup > 10x? ✅ YES
```

- [ ] **Step 3: If any threshold fails, record the actual numbers and investigate**

If `MGET < 5ms` fails with N=100, check Redis connection latency:
```bash
redis-cli -h $REDIS_HOST ping
redis-cli -h $REDIS_HOST --latency-history -i 1
```

If `MongoDB < 30ms` fails, confirm the index exists:
```bash
# In mongo shell or Compass
db.approval_requests.getIndexes()
# Should show: { targetEntityType: 1, targetEntityId: 1 }
```

If missing, the index is created by `ensureApprovalIndexes()` on startup — run the dev server once to trigger it, then re-run the test.

- [ ] **Step 4: Commit**

```bash
git add scripts/stress-test-approval-locks.ts
git commit -m "feat(approval): add stress test benchmark — batch DataLoader vs serial per-row queries"
```

---

## Final Verification

- [ ] **Run the full test suite**

```bash
npx vitest run 2>&1 | tail -20
```

Expected: all tests pass.

- [ ] **Check TypeScript**

```bash
npx tsc --noEmit 2>&1 | grep -v node_modules | wc -l
```

Expected: `0` lines of errors.

- [ ] **Start the dev server and manually verify a table with locked rows**

```bash
npm run dev
```

Open a table page with multiple locked rows. Confirm:
1. All locked rows show their badge on first load (no progressive appearance after a few seconds).
2. Creating a new approval request causes the row badge to appear without page refresh.
3. Approving/rejecting causes the badge to clear without page refresh.
4. Browser DevTools → Network shows one GraphQL query for the list (no N separate `entityPendingApproval` requests firing).
5. WebSocket frames show one `entityTypeLocksUpdated` subscription per table, not one per row.
