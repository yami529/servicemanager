/**
 * Multi-Approval System — Entity Lock Check
 *
 * Helper to check if an entity is locked by a pending approval request.
 * Used by existing resolvers to prevent conflicting changes.
 */

import { GraphQLError } from "graphql";
import { getEntityLockMetadata } from "./redis-lock";
import { findPendingRequestByEntity } from "./mongo-store";
import type { ApprovalRequest, LockMetadata } from "./types";

export interface LockCheckResult {
  locked: boolean;
  request?: ApprovalRequest;
  metadata?: LockMetadata;
  message?: string;
}

function buildLockMessage(entityType: string, metadata: LockMetadata): string {
  return `This ${entityType} has a pending ${metadata.type} awaiting approval (Level ${metadata.currentLevel}/${metadata.requiredLevels}). Only the request creator can cancel it.`;
}

/**
 * Check if an entity has a pending approval lock.
 * First checks Redis (fast), then falls back to MongoDB (durable).
 */
export async function checkEntityApprovalLock(
  entityType: string,
  entityId: string
): Promise<LockCheckResult> {
  // Fast path: check Redis for full metadata
  const metadata = await getEntityLockMetadata(entityType, entityId);
  if (metadata) {
    return {
      locked: true,
      metadata,
      message: buildLockMessage(entityType, metadata),
    };
  }

  // Fallback: check MongoDB directly (handles Redis failures/stale data / legacy plain IDs)
  const request = await findPendingRequestByEntity(entityType, entityId);
  if (request) {
    return {
      locked: true,
      request,
      message: `This ${entityType} has a pending change awaiting approval (Level ${request.currentLevel}/${request.requiredLevels}). Only the request creator can cancel it.`,
    };
  }

  return { locked: false };
}

/**
 * Assert that an entity is NOT locked.
 * Throws a GraphQLError with code ENTITY_LOCKED if locked.
 */
export async function assertEntityNotLocked(
  entityType: string,
  entityId: string
): Promise<void> {
  const result = await checkEntityApprovalLock(entityType, entityId);
  if (result.locked) {
    throw new GraphQLError(result.message!, {
      extensions: { code: "ENTITY_LOCKED" },
    });
  }
}
