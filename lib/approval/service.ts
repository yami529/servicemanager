/**
 * Multi-Approval System — Service Layer
 *
 * Orchestrates the full approval flow:
 * - createRequest
 * - approveRequest
 * - rejectRequest
 * - cancelRequest
 *
 * These functions handle the business logic, validation, state transitions,
 * lock management, and audit logging.
 */

import { GraphQLError } from "graphql";
import { auditLogger } from "@/lib/audit/audit-logger";
import { AuditEventType, AuditStatus, AuditUserType } from "@/lib/audit/audit-types";
import { getApprovalConfig } from "./config";
import {
  createApprovalRequest,
  findApprovalRequestById,
  castVote,
  updateRequestStatus,
  markRequestExecuted,
  markRequestFailed,
  findPendingRequestByEntity,
} from "./mongo-store";
import {
  setEntityLock,
  updateEntityLockLevel,
  incrementPendingCount,
  decrementPendingCount,
  releaseAllLocksForRequest,
} from "./redis-lock";
import { executeApprovalRequest } from "./dispatcher";
import {
  validateCanCreateRequest,
  validateCanVote,
  validateVoteLevel,
  validateCanCancel,
  isFullyApprovedAfterVote,
  getNextLevel,
} from "./validators";
import { verifyPayloadHash } from "./verify-payload";
import {
  ApprovalRequestStatus,
  ApprovalVoteAction,
  ApprovalRequestType,
  type ApprovalRequest,
} from "./types";
import { pubsub, EVENTS } from "@/lib/graphql/pubsub";

function publishLockCreated(
  request: ApprovalRequest,
  entityType: string,
  entityId: string
): void {
  const lockEvent = {
    id: request._id.toString(),
    type: request.type,
    status: request.status,
    currentLevel: request.currentLevel,
    requiredLevels: request.requiredLevels,
    requestedBy: request.requestedBy,
    targetEntityType: entityType,
    targetEntityId: entityId,
  };

  void pubsub.publish(
    `${EVENTS.APPROVAL_REQUEST_UPDATED}:${entityType}:${entityId}`,
    { entityApprovalUpdated: lockEvent }
  );

  void pubsub.publish(
    `${EVENTS.ENTITY_TYPE_LOCKS_UPDATED}:${entityType}`,
    {
      entityTypeLocksUpdated: {
        entityId,
        lock: {
          requestId: request._id.toString(),
          type: request.type,
          status: request.status,
          currentLevel: request.currentLevel,
          requiredLevels: request.requiredLevels,
          requestedBy: request.requestedBy,
          payloadHash: request.payloadHash,
          lockedAt: request.requestedAt.toISOString(),
          expiresAt: request.expiresAt.toISOString(),
        },
      },
    }
  );
}

// ---------------------------------------------------------------------------
// Create Request
// ---------------------------------------------------------------------------

export interface CreateRequestParams {
  type: ApprovalRequestType;
  targetEntityType?: string | null;
  targetEntityId?: string | null;
  payload: unknown;
  requestedById: string;
  requestedBy: { name: string | null; email: string };
  userHasPermission: boolean;
}

export async function createRequest(
  params: CreateRequestParams
): Promise<ApprovalRequest> {
  const config = await getApprovalConfig(params.type);
  validateCanCreateRequest(config, params.userHasPermission);

  // Check for existing entity lock
  if (params.targetEntityType && params.targetEntityId) {
    const existing = await findPendingRequestByEntity(
      params.targetEntityType,
      params.targetEntityId
    );
    if (existing) {
      throw new GraphQLError(
        `This ${params.targetEntityType} has a pending change awaiting approval ` +
          `(Level ${existing.currentLevel}/${existing.requiredLevels}). ` +
          `Only the request creator can cancel it.`,
        { extensions: { code: "ENTITY_LOCKED" } }
      );
    }
  }

  // Create in MongoDB
  const request = await createApprovalRequest(
    {
      type: params.type,
      targetEntityType: params.targetEntityType ?? null,
      targetEntityId: params.targetEntityId ?? null,
      payload: params.payload,
      requestedById: params.requestedById,
      requestedBy: params.requestedBy,
    },
    config.requiredLevels,
    config.expiryHours
  );

  // Set Redis lock
  const ttlSeconds = config.expiryHours * 60 * 60;
  if (params.targetEntityType && params.targetEntityId) {
    const lockMetadata = {
      requestId: request._id.toString(),
      type: request.type,
      currentLevel: request.currentLevel,
      requiredLevels: request.requiredLevels,
      requestedBy: request.requestedBy,
      payloadHash: request.payloadHash,
      status: "PENDING" as const,
      lockedAt: request.requestedAt.toISOString(),
      expiresAt: request.expiresAt.toISOString(),
    };
    const lockAcquired = await setEntityLock(
      params.targetEntityType,
      params.targetEntityId,
      lockMetadata,
      ttlSeconds
    );
    if (!lockAcquired) {
      // Race condition — clean up
      const { getRequestsCollection } = await import("./mongo-store");
      const coll = getRequestsCollection();
      if (coll) await coll.deleteOne({ _id: request._id });
      throw new GraphQLError(
        `This ${params.targetEntityType} already has a pending approval request.`,
        { extensions: { code: "ENTITY_LOCKED" } }
      );
    }

    publishLockCreated(request, params.targetEntityType, params.targetEntityId);
  }

  // Update counters
  await incrementPendingCount(params.requestedById);

  // Audit log
  auditLogger.log({
    eventType: AuditEventType.APPROVAL_REQUESTED,
    userId: params.requestedById as unknown as number,
    userType: AuditUserType.ADMIN,
    action: "CREATE",
    entityType: params.type,
    entityId: request._id.toString(),
    status: AuditStatus.SUCCESS,
    details: {
      targetEntityType: params.targetEntityType,
      targetEntityId: params.targetEntityId,
      requiredLevels: config.requiredLevels,
      expiresAt: request.expiresAt.toISOString(),
    },
    source: "admin-panel",
  });

  return request;
}

// ---------------------------------------------------------------------------
// Approve Request
// ---------------------------------------------------------------------------

export interface ApproveRequestParams {
  requestId: string;
  approverId: string;
  approver: { name: string | null; email: string };
  approverHasPermission: boolean;
  note?: string | null;
}

export async function approveRequest(
  params: ApproveRequestParams
): Promise<ApprovalRequest> {
  const request = await findApprovalRequestById(params.requestId);
  if (!request) {
    throw new GraphQLError("Approval request not found", {
      extensions: { code: "NOT_FOUND" },
    });
  }

  validateCanVote(request, params.approverId, params.approverHasPermission);

  const nextLevel = getNextLevel(request);
  validateVoteLevel(request, nextLevel);

  // Cast the vote
  const updatedRequest = await castVote(params.requestId, {
    approvalRequestId: params.requestId,
    approverId: params.approverId,
    approver: params.approver,
    action: ApprovalVoteAction.APPROVE,
    note: params.note,
    level: nextLevel,
  });

  // Audit log
  auditLogger.log({
    eventType: AuditEventType.APPROVAL_GRANTED,
    userId: params.approverId as unknown as number,
    userType: AuditUserType.ADMIN,
    action: "APPROVE",
    entityType: request.type,
    entityId: request._id.toString(),
    status: AuditStatus.SUCCESS,
    details: {
      level: nextLevel,
      note: params.note,
    },
    source: "admin-panel",
  });

  // Check if fully approved
  if (isFullyApprovedAfterVote(updatedRequest)) {
    return executeFullyApprovedRequest(updatedRequest, params.approverId);
  }

  // Update lock level so UI shows current progress
  if (request.targetEntityType && request.targetEntityId) {
    await updateEntityLockLevel(
      request.targetEntityType,
      request.targetEntityId,
      updatedRequest.currentLevel
    );
  }

  return updatedRequest;
}

// ---------------------------------------------------------------------------
// Reject Request
// ---------------------------------------------------------------------------

export interface RejectRequestParams {
  requestId: string;
  approverId: string;
  approver: { name: string | null; email: string };
  approverHasPermission: boolean;
  reason: string;
}

export async function rejectRequest(
  params: RejectRequestParams
): Promise<ApprovalRequest> {
  const request = await findApprovalRequestById(params.requestId);
  if (!request) {
    throw new GraphQLError("Approval request not found", {
      extensions: { code: "NOT_FOUND" },
    });
  }

  validateCanVote(request, params.approverId, params.approverHasPermission);

  const nextLevel = getNextLevel(request);

  // Cast reject vote (we record it even though request is immediately rejected)
  await castVote(params.requestId, {
    approvalRequestId: params.requestId,
    approverId: params.approverId,
    approver: params.approver,
    action: ApprovalVoteAction.REJECT,
    note: params.reason,
    level: nextLevel,
  });

  // Mark as rejected
  const rejected = await updateRequestStatus(
    params.requestId,
    ApprovalRequestStatus.REJECTED,
    params.approverId,
    params.reason
  );

  // Release locks
  await releaseAllLocksForRequest(
    request.targetEntityType,
    request.targetEntityId
  );

  // Decrement pending count for maker
  await decrementPendingCount(request.requestedById);

  // Audit log
  auditLogger.log({
    eventType: AuditEventType.APPROVAL_DENIED,
    userId: params.approverId as unknown as number,
    userType: AuditUserType.ADMIN,
    action: "REJECT",
    entityType: request.type,
    entityId: request._id.toString(),
    status: AuditStatus.SUCCESS,
    details: {
      level: nextLevel,
      reason: params.reason,
    },
    source: "admin-panel",
  });

  return rejected;
}

// ---------------------------------------------------------------------------
// Cancel Request
// ---------------------------------------------------------------------------

export interface CancelRequestParams {
  requestId: string;
  userId: string;
}

export async function cancelRequest(
  params: CancelRequestParams
): Promise<ApprovalRequest> {
  const request = await findApprovalRequestById(params.requestId);
  if (!request) {
    throw new GraphQLError("Approval request not found", {
      extensions: { code: "NOT_FOUND" },
    });
  }

  validateCanCancel(request, params.userId);

  const cancelled = await updateRequestStatus(
    params.requestId,
    ApprovalRequestStatus.CANCELLED,
    params.userId,
    "Cancelled by creator"
  );

  // Release locks
  await releaseAllLocksForRequest(
    request.targetEntityType,
    request.targetEntityId
  );

  // Decrement pending count for maker
  await decrementPendingCount(request.requestedById);

  // Audit log
  auditLogger.log({
    eventType: AuditEventType.APPROVAL_CANCELLED,
    userId: params.userId as unknown as number,
    userType: AuditUserType.ADMIN,
    action: "CANCEL",
    entityType: request.type,
    entityId: request._id.toString(),
    status: AuditStatus.SUCCESS,
    source: "admin-panel",
  });

  return cancelled;
}

// ---------------------------------------------------------------------------
// Execute Fully Approved Request
// ---------------------------------------------------------------------------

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
    executionError = error instanceof Error ? error.message : "Unknown execution error";
    console.error(`❌ Approval execution failed for ${request._id}:`, executionError);
  }

  // Mark final status
  let finalRequest: ApprovalRequest;
  if (executionError) {
    finalRequest = await markRequestFailed(request._id.toString(), executionError);
  } else {
    finalRequest = await markRequestExecuted(
      request._id.toString(),
      executionResult
    );
  }

  // Release locks
  await releaseAllLocksForRequest(
    request.targetEntityType,
    request.targetEntityId
  );

  // Decrement pending count for maker
  await decrementPendingCount(request.requestedById);

  // Audit log
  auditLogger.log({
    eventType: AuditEventType.APPROVAL_EXECUTED,
    userId: finalApproverId as unknown as number,
    userType: AuditUserType.ADMIN,
    action: "EXECUTE",
    entityType: request.type,
    entityId: request._id.toString(),
    status: executionError ? AuditStatus.FAILURE : AuditStatus.SUCCESS,
    details: {
      success: !executionError,
      error: executionError,
      result: executionResult,
    },
    source: "admin-panel",
  });

  return finalRequest;
}

// ---------------------------------------------------------------------------
// Expire Requests (called by cron job)
// ---------------------------------------------------------------------------

export async function expireRequests(): Promise<number> {
  const { findExpiredApprovalRequests, updateRequestStatus } = await import("./mongo-store");
  const expiredRequests = await findExpiredApprovalRequests();

  for (const request of expiredRequests) {
    try {
      await updateRequestStatus(
        request._id.toString(),
        ApprovalRequestStatus.EXPIRED,
        "system",
        "Request expired"
      );

      await releaseAllLocksForRequest(
        request.targetEntityType,
        request.targetEntityId
      );

      await decrementPendingCount(request.requestedById);

      auditLogger.log({
        eventType: AuditEventType.APPROVAL_EXPIRED,
        userId: 0,
        userType: AuditUserType.SYSTEM,
        action: "EXPIRE",
        entityType: request.type,
        entityId: request._id.toString(),
        status: AuditStatus.SUCCESS,
        source: "background-job",
      });
    } catch (error) {
      console.error(`❌ Failed to expire request ${request._id}:`, error);
    }
  }

  return expiredRequests.length;
}
