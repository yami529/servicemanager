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
