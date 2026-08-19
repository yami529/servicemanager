# Approval Lock — Batch DataLoader + Payload Hash Verification

**Date:** 2026-05-15
**Status:** Approved

---

## Problem Statement

Two compounding bugs make row-level approval locking unreliable at scale:

1. **N+1 query explosion.** Every table row mounts `useEntityApprovalLock(entityType, entityId)`,
   which fires one GraphQL query + one WebSocket subscription per row. With 50 locked rows the
   browser opens 50 queries and 50 subscriptions simultaneously. The connection pool saturates and
   most rows never resolve their lock state — they silently render as unlocked.

2. **Redis durability gap.** Locks are stored primarily as Redis keys with a TTL. If Redis restarts
   or a TTL expires while the approval is still pending in MongoDB, the row silently appears
   unlocked. There is no self-repair path in the current hot code.

A third issue is identified during design:

3. **No payload integrity check at execution.** `payloadHash` is computed and stored in MongoDB at
   request creation but is never verified before the dispatcher runs. A direct MongoDB edit between
   request creation and final approval would pass undetected.

---

## Goals

- All locked rows in any table render with their lock badge on first load, regardless of table size.
- Lock state survives Redis restarts and TTL expiry (MongoDB is authoritative; Redis is a cache).
- `approvalLock` field on every entity type exposes `payloadHash` as a tamper-evident fingerprint.
- Payload hash is verified before execution; mismatch blocks execution and raises an audit event.
- One WebSocket subscription per table replaces N per-row subscriptions.
- A stress test establishes the throughput limits of the new implementation.

---

## Non-Goals

- No changes to the approval voting flow, expiry logic, or dispatcher registry.
- No changes to per-entity detail-page subscriptions (`entityApprovalUpdated`) — those stay.
- No new tables or Postgres migrations — MongoDB `approval_requests` remains the source of truth.

---

## Architecture

### 1. Data Model — `LockMetadata` and `EntityLock` GraphQL type

`LockMetadata` (the Redis payload) gains three fields:

```typescript
interface LockMetadata {
  requestId: string;
  type: ApprovalRequestType;
  currentLevel: number;
  requiredLevels: number;
  requestedBy: { name: string | null; email: string };
  payloadHash: string;   // SHA-256 of JSON.stringify(payload), copied from MongoDB at lock creation
  status: "PENDING";
  lockedAt: string;      // ISO timestamp — when the lock was set
  expiresAt: string;     // ISO timestamp — when the approval request expires
}
```

New GraphQL type `EntityLock`, added to every entity type that can be locked:

```graphql
type EntityLock {
  requestId: ID!
  type: String!
  status: String!
  currentLevel: Int!
  requiredLevels: Int!
  payloadHash: String!
  requestedBy: ApprovalRequestedBy!
  lockedAt: String!
  expiresAt: String!
}
```

`approvalLock: EntityLock` is added as a nullable field to: `MobileUser`, `AdminWebUser`, `Role`,
`Workflow`, `WorkflowStep`, `Form`, `Biller`, `ExternalBank`, `WalletTier`, `AppScreen`,
`ExchangeRate`, `AccountCategory`, and any future entity type that registers a dispatcher.

### 2. DataLoader — Batch Lock Resolution

A `DataLoader<string, EntityLock | null>` is created per `entityType` per GraphQL request and
stored in the Apollo Server context (`context.approvalLockLoaders[entityType]`).

When a list query returns N entities, all N `approvalLock` field resolvers enqueue their entity ID.
DataLoader fires exactly once per batch:

```
batch(entityType, ids[]):
  1. MGET all lock keys from Redis in one call (batchCheckEntityLocks)
  2. Collect ids with no Redis hit → missedIds
  3. findPendingRequestsByEntities(entityType, missedIds)  ← MongoDB $in
  4. For each MongoDB hit:
       a. Re-construct LockMetadata (including payloadHash, lockedAt, expiresAt)
       b. setEntityLock(entityType, id, metadata, ttl)    ← self-heal Redis
  5. Merge Redis + MongoDB results
  6. Return results in the same order as input ids (null for unlocked entities)
```

**Self-healing invariant:** A Redis cache miss for a pending approval request causes exactly one
extra MongoDB read and one Redis SETEX. After the first page load following a TTL expiry, Redis
is repaired for the duration of the remaining approval window.

**DataLoader placement:** `context.approvalLockLoaders` is a `Map<string, DataLoader>` initialised
lazily per entity type in the Apollo context factory. Loaders are scoped per HTTP request — no
cross-request sharing.

### 3. Payload Hash Verification at Execution

In `service.ts → executeFullyApprovedRequest`, insert a hash gate before calling
`executeApprovalRequest`:

```
currentHash = sha256(JSON.stringify(request.payload))

if currentHash !== request.payloadHash:
  markRequestFailed(PAYLOAD_TAMPERED)
  releaseAllLocksForRequest(...)
  auditLogger.log(APPROVAL_EXECUTED, FAILURE, { expectedHash, actualHash })
  throw GraphQLError("Payload tampered", { code: "PAYLOAD_TAMPERED" })
```

If the hashes match, execution proceeds as before.

**Why this is sufficient:** `payload` is written once to MongoDB and never mutated by application
code. The hash was computed from the same data at write time using the same
`crypto.sha256(JSON.stringify(payload))` function. Any modification — direct database edit,
deserialization bug producing key reordering, or code defect — will produce a different hash.

**Key ordering note:** `JSON.stringify` does not guarantee key order across all engines. The hash
must be computed from the canonical form already stored in `payloadHash` — i.e. hash the raw
MongoDB BSON-serialised string, not a re-parsed JS object. The current `hashPayload` function in
`mongo-store.ts` uses `JSON.stringify(payload)` on the input at write time. At verification time
we read back `request.payload` from MongoDB (which round-trips through BSON) and re-stringify it.
This is safe as long as BSON preserves key order (it does for documents). If a future payload type
is not BSON-stable, the canonical hash must be stored as a separate verified field.

### 4. Real-Time Subscriptions — Entity-Type Level

Add a new subscription:

```graphql
type EntityLockEvent {
  entityId: ID!
  lock: EntityLock   # null means lock was released
}

subscription EntityTypeLocksUpdated($entityType: String!) {
  entityTypeLocksUpdated(entityType: $entityType): EntityLockEvent!
}
```

Table components subscribe to `entityTypeLocksUpdated(entityType)` — one WebSocket subscription
per table. Per-entity detail pages continue to use the existing `entityApprovalUpdated(entityType,
entityId)` subscription for fine-grained real-time updates.

**Publish points** — `entityTypeLocksUpdated` is published from:

| Event | Where published |
|---|---|
| Lock set (request created) | `service.ts → createRequest` |
| Lock level updated (vote cast, not yet fully approved) | `service.ts → approveRequest` |
| Lock released — fully approved + executed | `service.ts → executeFullyApprovedRequest` |
| Lock released — rejected | `service.ts → rejectRequest` |
| Lock released — cancelled | `service.ts → cancelRequest` |
| Lock released — expired | `service.ts → expireRequests` |

On receiving `entityTypeLocksUpdated`, the table component calls `refetch()` on its list query.
The DataLoader re-runs in batch and all rows update atomically.

### 5. Lock Clear Path

No structural changes. `releaseAllLocksForRequest` is already called in all four terminal paths
(executed, rejected, cancelled, expired). The only addition is the `entityTypeLocksUpdated`
publish call after each `releaseAllLocksForRequest` call.

---

## Data Flow

```
Table mounts
  → mobileUsers(context) query, requesting approvalLock on each user
  → Resolver fetches users list (Postgres/existing)
  → Each user's approvalLock field resolver enqueues userId into DataLoader
  → DataLoader fires:
      Redis MGET(all userIds) → hits returned directly
      MongoDB $in(missed userIds) → re-set Redis for each hit (self-heal)
  → All rows rendered with correct lock state in ONE round trip
  → Table opens ONE subscription: entityTypeLocksUpdated("MobileUser")

Lock event occurs (new request / vote / release)
  → service.ts publishes entityTypeLocksUpdated("MobileUser", entityId, lock|null)
  → Table receives event → refetch list query
  → DataLoader re-runs in batch → all rows updated

Final approval vote cast
  → approveRequest → isFullyApprovedAfterVote = true
  → executeFullyApprovedRequest:
      verifyPayloadHash(request)  ← NEW
        match  → executeApprovalRequest(request.payload)
        no match → PAYLOAD_TAMPERED → FAILED + release lock + audit
      markRequestExecuted / markRequestFailed
      releaseAllLocksForRequest  → Redis DEL
      publish entityTypeLocksUpdated (lock = null)
  → Table refetches → row badge clears
```

---

## Files to Create / Modify

| File | Change |
|---|---|
| `lib/approval/types.ts` | Extend `LockMetadata` with `payloadHash`, `lockedAt`, `expiresAt` |
| `lib/approval/entity-lock-loader.ts` | **NEW** — DataLoader factory; batch Redis + MongoDB + self-heal |
| `lib/approval/redis-lock.ts` | Pass `payloadHash`, `lockedAt`, `expiresAt` into `setEntityLock`; update `rebuildLocksFromPendingRequests` |
| `lib/approval/service.ts` | Add `verifyPayloadHash` gate in `executeFullyApprovedRequest`; publish `entityTypeLocksUpdated` at all lock events |
| `lib/graphql/context.ts` | Add `approvalLockLoaders: Map<string, DataLoader>` to context |
| `lib/graphql/schema/typeDefs/*.ts` | Add `EntityLock` type; add `approvalLock: EntityLock` to all entity types |
| `lib/graphql/schema/resolvers/*.ts` | Add `approvalLock` field resolver using `context.approvalLockLoaders` for each entity type |
| `lib/graphql/schema/resolvers/approvals.ts` | Add `entityTypeLocksUpdated` subscription; publish from all lock events |
| `hooks/use-entity-approval-lock.ts` | Keep for detail pages; remove table-level usage |
| `components/approvals/approval-guard.tsx` | Accept `approvalLock` prop instead of calling hook internally (for table rows) |
| `components/users/users-table.tsx` | Subscribe to `entityTypeLocksUpdated`; pass `approvalLock` as prop to row components |
| (All other table components similarly) | Same pattern as users-table.tsx |

---

## Stress Test

A stress test script (`scripts/stress-test-approval-locks.ts`) will be written and run after
implementation to establish throughput limits.

**What it measures:**

| Metric | Method |
|---|---|
| Baseline: per-row query time for N rows | Simulate N parallel `entityPendingApproval` GraphQL queries |
| New: batch DataLoader time for N rows | Simulate `mobileUsers` query with `approvalLock` for N rows |
| Redis MGET latency at N=10, 50, 100, 500 | Direct Redis timing |
| MongoDB `$in` fallback latency at N=10, 50, 100, 500 | With Redis fully cold |
| Self-heal overhead | Time to repair N Redis misses from MongoDB |
| Subscription fanout — events/sec at N concurrent subscribers | Publish N events, measure delivery |

**Pass criteria:**

- Batch DataLoader for 100 locked rows completes in < 50ms total (vs expected ~5s for 100 parallel per-row queries at 50ms each).
- Redis MGET for 500 IDs < 5ms.
- MongoDB fallback for 100 missed IDs < 30ms.
- Subscription delivers to 50 concurrent table subscribers within 200ms of publish.

---

## Error Handling

| Scenario | Behaviour |
|---|---|
| Redis down during batch | DataLoader falls through entirely to MongoDB; no error surfaced to UI |
| MongoDB down during DataLoader fallback | Cache miss returns `null` (row appears unlocked); background job will repair on next startup via `rebuildLocksFromPendingRequests` |
| `PAYLOAD_TAMPERED` | Request marked FAILED; entity lock released (row becomes actionable); audit log written with both hashes; GraphQL error returned to approver |
| DataLoader batch size > 100 | DataLoader splits into chunks of 100 automatically via `maxBatchSize` config |
| Entity type has no DataLoader registered | Field resolver returns `null` — same as unlocked. No crash. |

---

## Security Properties

- `payloadHash` is a read-only fingerprint — it cannot be used to derive the payload contents.
- The hash is computed server-side at write time and never accepted from the client.
- Verification re-derives the hash from MongoDB data, not from Redis or client input.
- Hash mismatch is a hard block: execution does not proceed, locks are released, and the event is audited with full context.
