/**
 * Multi-Approval System — Redis Lock Management
 *
 * Fast, atomic entity locking using Redis.
 * Prevents conflicting changes when an entity has a pending approval.
 */

import { GraphQLError } from "graphql";
import { redis } from "@/lib/db/redis";
import type { EntityLockKey, LockMetadata } from "./types";

const LOCK_PREFIX = "approval:lock:";
const PENDING_PREFIX = "approval:pending:";
const AWAITING_PREFIX = "approval:awaiting:";

/**
 * Build the Redis key for an entity lock.
 */
export function buildLockKey(entityType: string, entityId: string): string {
  return `${LOCK_PREFIX}${entityType}:${entityId}`;
}

/**
 * Build the Redis key for a user's pending request count.
 */
export function buildPendingKey(userId: string): string {
  return `${PENDING_PREFIX}${userId}`;
}

/**
 * Build the Redis key for a user's awaiting approval count.
 */
export function buildAwaitingKey(userId: string): string {
  return `${AWAITING_PREFIX}${userId}`;
}

/**
 * Check if an entity has a pending approval lock.
 * Returns the lock metadata if locked, null otherwise.
 * @deprecated Use getEntityLockMetadata for new code.
 */
export async function checkEntityLock(
  entityType: string,
  entityId: string
): Promise<string | null> {
  try {
    const lock = await redis.get(buildLockKey(entityType, entityId));
    return lock || null;
  } catch {
    // Redis down — fallback to no lock (will be caught by MongoDB uniqueness check)
    return null;
  }
}

/**
 * Get full lock metadata from Redis.
 */
export async function getEntityLockMetadata(
  entityType: string,
  entityId: string
): Promise<LockMetadata | null> {
  try {
    const raw = await redis.get(buildLockKey(entityType, entityId));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as LockMetadata;
    } catch {
      // Legacy plain ID stored — treat as no metadata
      return null;
    }
  } catch {
    return null;
  }
}

/**
 * Batch check locks for multiple entities.
 * Returns a Map of entityId → lock metadata for locked entities.
 */
export async function batchCheckEntityLocks(
  entityType: string,
  entityIds: string[]
): Promise<Map<string, LockMetadata>> {
  if (entityIds.length === 0) return new Map();

  const keys = entityIds.map((id) => buildLockKey(entityType, id));

  try {
    const values = await redis.mget(...keys);
    const locked = new Map<string, LockMetadata>();

    for (let i = 0; i < entityIds.length; i++) {
      if (values[i]) {
        try {
          const metadata = JSON.parse(values[i]!) as LockMetadata;
          locked.set(entityIds[i], metadata);
        } catch {
          // Legacy plain ID — skip
        }
      }
    }

    return locked;
  } catch {
    return new Map();
  }
}

/**
 * Set an entity lock atomically with full metadata.
 * Returns true if lock was acquired, false if already locked.
 */
export async function setEntityLock(
  entityType: string,
  entityId: string,
  metadata: LockMetadata,
  ttlSeconds: number
): Promise<boolean> {
  const key = buildLockKey(entityType, entityId);

  try {
    // SET key value EX ttl NX — only set if not exists
    const result = await redis.set(key, JSON.stringify(metadata), "EX", ttlSeconds, "NX");
    return result === "OK";
  } catch {
    // Redis down — cannot guarantee atomicity
    throw new GraphQLError("Unable to acquire approval lock — Redis unavailable", {
      extensions: { code: "SERVICE_UNAVAILABLE" },
    });
  }
}

/**
 * Update the currentLevel in an existing lock's metadata.
 * Called after each approved vote.
 */
export async function updateEntityLockLevel(
  entityType: string,
  entityId: string,
  newLevel: number
): Promise<void> {
  const key = buildLockKey(entityType, entityId);

  try {
    const raw = await redis.get(key);
    if (!raw) return;

    const ttl = await redis.ttl(key);
    const metadata = JSON.parse(raw) as LockMetadata;
    metadata.currentLevel = newLevel;

    if (ttl > 0) {
      await redis.set(key, JSON.stringify(metadata), "EX", ttl);
    } else {
      await redis.set(key, JSON.stringify(metadata));
    }
  } catch {
    // Best effort — lock will expire via TTL anyway
  }
}

/**
 * Release an entity lock.
 */
export async function releaseEntityLock(
  entityType: string,
  entityId: string
): Promise<void> {
  try {
    await redis.del(buildLockKey(entityType, entityId));
  } catch {
    // Best effort — lock will expire via TTL anyway
  }
}

/**
 * Set a global lock for actions that don't target a specific entity.
 * Uses a composite key of type + unique identifier.
 */
export async function setGlobalLock(
  type: string,
  uniqueKey: string,
  metadata: LockMetadata,
  ttlSeconds: number
): Promise<boolean> {
  return setEntityLock("GLOBAL", `${type}:${uniqueKey}`, metadata, ttlSeconds);
}

/**
 * Release a global lock.
 */
export async function releaseGlobalLock(type: string, uniqueKey: string): Promise<void> {
  return releaseEntityLock("GLOBAL", `${type}:${uniqueKey}`);
}

/**
 * Increment a user's pending request count.
 */
export async function incrementPendingCount(userId: string): Promise<void> {
  try {
    await redis.incr(buildPendingKey(userId));
  } catch {
    // Best effort
  }
}

/**
 * Decrement a user's pending request count.
 */
export async function decrementPendingCount(userId: string): Promise<void> {
  try {
    await redis.decr(buildPendingKey(userId));
  } catch {
    // Best effort
  }
}

/**
 * Increment a user's awaiting approval count.
 */
export async function incrementAwaitingCount(userId: string): Promise<void> {
  try {
    await redis.incr(buildAwaitingKey(userId));
  } catch {
    // Best effort
  }
}

/**
 * Decrement a user's awaiting approval count.
 */
export async function decrementAwaitingCount(userId: string): Promise<void> {
  try {
    await redis.decr(buildAwaitingKey(userId));
  } catch {
    // Best effort
  }
}

/**
 * Get a user's stats from Redis.
 */
export async function getUserApprovalStats(userId: string): Promise<{
  pendingCount: number;
  awaitingCount: number;
}> {
  try {
    const [pending, awaiting] = await redis.mget(
      buildPendingKey(userId),
      buildAwaitingKey(userId)
    );
    return {
      pendingCount: parseInt(pending || "0", 10),
      awaitingCount: parseInt(awaiting || "0", 10),
    };
  } catch {
    return { pendingCount: 0, awaitingCount: 0 };
  }
}

/**
 * Release all locks for a given approval request.
 * Used when a request is approved, rejected, cancelled, or expired.
 */
export async function releaseAllLocksForRequest(
  entityType: string | null,
  entityId: string | null
): Promise<void> {
  if (entityType && entityId) {
    await releaseEntityLock(entityType, entityId);
  }
}

/**
 * Rebuild all Redis locks from a list of pending approval requests.
 * Called on startup to ensure Redis is in sync with MongoDB.
 */
export async function rebuildLocksFromPendingRequests(
  requests: Array<{
    _id: string;
    type: string;
    currentLevel: number;
    requiredLevels: number;
    requestedBy: { name: string | null; email: string };
    targetEntityType: string | null;
    targetEntityId: string | null;
    payloadHash: string;
    requestedAt: Date;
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
        payloadHash: req.payloadHash,
        status: "PENDING",
        lockedAt: req.requestedAt.toISOString(),
        expiresAt: req.expiresAt.toISOString(),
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
