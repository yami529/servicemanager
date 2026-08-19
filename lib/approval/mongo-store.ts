/**
 * Multi-Approval System — MongoDB Store
 *
 * All approval data lives in MongoDB:
 * - approval_configs   : per-feature configuration
 * - approval_requests  : approval documents with embedded votes and history
 *
 * PostgreSQL stays completely clean.
 */

import { GraphQLError } from "graphql";
import { mongoClient } from "@/lib/db/mongodb-client";
import { ObjectId, type Collection } from "mongodb";
import { normalizePayload } from "./normalize-payload";
import {
  ApprovalRequestStatus,
  ApprovalVoteAction,
  type ApprovalRequest,
  type ApprovalConfig,
  type CreateApprovalRequestInput,
  type CastVoteInput,
  type ApprovalStats,
} from "./types";

const REQUESTS_COLLECTION = "approval_requests";
const CONFIGS_COLLECTION = "approval_configs";

export function getRequestsCollection(): Collection<ApprovalRequest> | null {
  return mongoClient.getCollection<ApprovalRequest>(REQUESTS_COLLECTION);
}

export function getConfigsCollection(): Collection<ApprovalConfig> | null {
  return mongoClient.getCollection<ApprovalConfig>(CONFIGS_COLLECTION);
}

// ---------------------------------------------------------------------------
// Indexes
// ---------------------------------------------------------------------------

/**
 * Ensure MongoDB indexes exist for approval collections.
 * Call once at startup.
 */
export async function ensureApprovalIndexes(): Promise<void> {
  const requestsColl = getRequestsCollection();
  const configsColl = getConfigsCollection();

  if (!requestsColl || !configsColl) {
    console.warn("⚠️ MongoDB not available — skipping approval index creation");
    return;
  }

  try {
    await requestsColl.createIndexes([
      { key: { status: 1, expiresAt: 1 }, name: "idx_status_expires" },
      { key: { requestedById: 1, status: 1 }, name: "idx_requester_status" },
      { key: { targetEntityType: 1, targetEntityId: 1 }, name: "idx_entity" },
      { key: { type: 1, status: 1 }, name: "idx_type_status" },
      { key: { "votes.approverId": 1, status: 1 }, name: "idx_voter_status" },
      { key: { expiresAt: 1 }, name: "idx_expires", expireAfterSeconds: 0 },
    ]);

    await configsColl.createIndexes([
      { key: { type: 1 }, name: "idx_type_unique", unique: true },
    ]);

    console.log("✅ Approval MongoDB indexes created");
  } catch (error) {
    console.warn("⚠️ Approval index creation:", error instanceof Error ? error.message : error);
  }
}

// ---------------------------------------------------------------------------
// Config Operations
// ---------------------------------------------------------------------------

export async function findApprovalConfig(type: string): Promise<ApprovalConfig | null> {
  const coll = getConfigsCollection();
  if (!coll) return null;
  return coll.findOne({ type } as any);
}

export async function findAllApprovalConfigs(): Promise<ApprovalConfig[]> {
  const coll = getConfigsCollection();
  if (!coll) return [];
  return coll.find({}).toArray();
}

export async function updateApprovalConfigInDb(
  type: string,
  updates: Partial<Pick<ApprovalConfig, "requiredLevels" | "expiryHours" | "isActive">>
): Promise<ApprovalConfig | null> {
  const coll = getConfigsCollection();
  if (!coll) return null;

  const result = await coll.findOneAndUpdate(
    { type } as any,
    { $set: { ...updates, updatedAt: new Date() } },
    { returnDocument: "after" }
  );

  return result;
}

// ---------------------------------------------------------------------------
// Approval Request CRUD
// ---------------------------------------------------------------------------

function hashPayload(payload: unknown): string {
  const crypto = require("crypto");
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(normalizePayload(payload)))
    .digest("hex");
}

export async function createApprovalRequest(
  input: CreateApprovalRequestInput,
  requiredLevels: number,
  expiryHours: number
): Promise<ApprovalRequest> {
  const coll = getRequestsCollection();
  if (!coll) {
    throw new GraphQLError("MongoDB not available — cannot create approval request", {
      extensions: { code: "SERVICE_UNAVAILABLE" },
    });
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + expiryHours * 60 * 60 * 1000);

  const doc: Omit<ApprovalRequest, "_id"> = {
    type: input.type,
    status: ApprovalRequestStatus.PENDING,
    targetEntityType: input.targetEntityType ?? null,
    targetEntityId: input.targetEntityId ?? null,
    payload: input.payload,
    payloadHash: hashPayload(input.payload),
    requestedById: input.requestedById,
    requestedBy: input.requestedBy,
    requestedAt: now,
    currentLevel: 0,
    requiredLevels,
    expiresAt,
    votes: [],
    history: [
      {
        _id: new ObjectId(),
        fromStatus: ApprovalRequestStatus.PENDING,
        toStatus: ApprovalRequestStatus.PENDING,
        actorId: input.requestedById,
        reason: "Request created",
        createdAt: now,
      },
    ],
    executedAt: null,
    executionResult: null,
    executionError: null,
    createdAt: now,
    updatedAt: now,
  };

  const result = await coll.insertOne(doc as any);
  return { ...doc, _id: result.insertedId };
}

export async function findApprovalRequestById(id: string): Promise<ApprovalRequest | null> {
  const coll = getRequestsCollection();
  if (!coll) return null;

  try {
    return coll.findOne({ _id: new ObjectId(id) } as any);
  } catch {
    return null;
  }
}

export async function findApprovalRequests(options: {
  status?: ApprovalRequestStatus;
  type?: string;
  requestedById?: string;
  approverId?: string;
  limit?: number;
  offset?: number;
  sort?: { field: string; direction: "asc" | "desc" };
}): Promise<{ requests: ApprovalRequest[]; total: number }> {
  const coll = getRequestsCollection();
  if (!coll) return { requests: [], total: 0 };

  const filter: Record<string, unknown> = {};

  if (options.status) filter.status = options.status;
  if (options.type) filter.type = options.type;
  if (options.requestedById) filter.requestedById = options.requestedById;
  if (options.approverId) {
    filter["votes.approverId"] = options.approverId;
  }

  const limit = Math.min(options.limit ?? 20, 100);
  const offset = Math.max(options.offset ?? 0, 0);
  const sortField = options.sort?.field ?? "createdAt";
  const sortDir = options.sort?.direction === "asc" ? 1 : -1;

  const [requests, total] = await Promise.all([
    coll
      .find(filter)
      .sort({ [sortField]: sortDir })
      .skip(offset)
      .limit(limit)
      .toArray(),
    coll.countDocuments(filter),
  ]);

  return { requests, total };
}

export async function findPendingApprovalRequests(): Promise<ApprovalRequest[]> {
  const coll = getRequestsCollection();
  if (!coll) return [];

  return coll
    .find({ status: ApprovalRequestStatus.PENDING })
    .sort({ createdAt: -1 })
    .toArray();
}

export async function findExpiredApprovalRequests(): Promise<ApprovalRequest[]> {
  const coll = getRequestsCollection();
  if (!coll) return [];

  return coll
    .find({
      status: ApprovalRequestStatus.PENDING,
      expiresAt: { $lt: new Date() },
    })
    .toArray();
}

// ---------------------------------------------------------------------------
// Vote & State Transitions
// ---------------------------------------------------------------------------

export async function castVote(
  requestId: string,
  input: CastVoteInput
): Promise<ApprovalRequest> {
  const coll = getRequestsCollection();
  if (!coll) {
    throw new GraphQLError("MongoDB not available — cannot cast vote", {
      extensions: { code: "SERVICE_UNAVAILABLE" },
    });
  }

  const now = new Date();
  const vote = {
    _id: new ObjectId(),
    approverId: input.approverId,
    approver: input.approver,
    level: input.level,
    action: input.action,
    note: input.note ?? null,
    createdAt: now,
  };

  const historyEntry = {
    _id: new ObjectId(),
    fromStatus: ApprovalRequestStatus.PENDING,
    toStatus: ApprovalRequestStatus.PENDING,
    actorId: input.approverId,
    action: input.action,
    level: input.level,
    reason: input.note ?? null,
    createdAt: now,
  };

  const updateOps: any = {
    $push: { votes: vote, history: historyEntry },
    $set: { updatedAt: now },
  };

  if (input.action === ApprovalVoteAction.APPROVE) {
    updateOps.$inc = { currentLevel: 1 };
  }

  const result = await coll.findOneAndUpdate(
    { _id: new ObjectId(requestId) },
    updateOps,
    { returnDocument: "after" }
  );

  if (!result) {
    throw new GraphQLError("Approval request not found", {
      extensions: { code: "NOT_FOUND" },
    });
  }

  return result;
}

export async function updateRequestStatus(
  requestId: string,
  newStatus: ApprovalRequestStatus,
  actorId: string,
  reason?: string
): Promise<ApprovalRequest> {
  const coll = getRequestsCollection();
  if (!coll) {
    throw new GraphQLError("MongoDB not available", {
      extensions: { code: "SERVICE_UNAVAILABLE" },
    });
  }

  const now = new Date();

  const result = await coll.findOneAndUpdate(
    { _id: new ObjectId(requestId) },
    {
      $set: { status: newStatus, updatedAt: now },
      $push: {
        history: {
          _id: new ObjectId(),
          fromStatus: ApprovalRequestStatus.PENDING, // Will be updated by caller if needed
          toStatus: newStatus,
          actorId,
          reason: reason ?? null,
          createdAt: now,
        },
      },
    },
    { returnDocument: "after" }
  );

  if (!result) {
    throw new GraphQLError("Approval request not found", {
      extensions: { code: "NOT_FOUND" },
    });
  }

  return result;
}

export async function markRequestExecuted(
  requestId: string,
  result: unknown
): Promise<ApprovalRequest> {
  const coll = getRequestsCollection();
  if (!coll) {
    throw new GraphQLError("MongoDB not available", {
      extensions: { code: "SERVICE_UNAVAILABLE" },
    });
  }

  const now = new Date();

  const updated = await coll.findOneAndUpdate(
    { _id: new ObjectId(requestId) },
    {
      $set: {
        status: ApprovalRequestStatus.FULLY_APPROVED,
        executedAt: now,
        executionResult: result ?? null,
        updatedAt: now,
      },
    },
    { returnDocument: "after" }
  );

  if (!updated) {
    throw new GraphQLError("Approval request not found", {
      extensions: { code: "NOT_FOUND" },
    });
  }

  return updated;
}

export async function markRequestFailed(
  requestId: string,
  error: string
): Promise<ApprovalRequest> {
  const coll = getRequestsCollection();
  if (!coll) {
    throw new GraphQLError("MongoDB not available", {
      extensions: { code: "SERVICE_UNAVAILABLE" },
    });
  }

  const now = new Date();

  const updated = await coll.findOneAndUpdate(
    { _id: new ObjectId(requestId) },
    {
      $set: {
        status: ApprovalRequestStatus.FAILED,
        executedAt: now,
        executionError: error,
        updatedAt: now,
      },
    },
    { returnDocument: "after" }
  );

  if (!updated) {
    throw new GraphQLError("Approval request not found", {
      extensions: { code: "NOT_FOUND" },
    });
  }

  return updated;
}

// ---------------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------------

export async function getApprovalStats(userId: string): Promise<ApprovalStats> {
  const coll = getRequestsCollection();
  if (!coll) {
    return {
      pendingMyApprovalCount: 0,
      myRequestsPendingCount: 0,
      approvedTodayCount: 0,
      rejectedTodayCount: 0,
    };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [
    pendingMyApprovalCount,
    myRequestsPendingCount,
    approvedTodayCount,
    rejectedTodayCount,
  ] = await Promise.all([
    // Pending approvals where I haven't voted yet and request is PENDING
    coll.countDocuments({
      status: ApprovalRequestStatus.PENDING,
      "votes.approverId": { $ne: userId },
      requestedById: { $ne: userId },
    }),
    // My pending requests
    coll.countDocuments({
      status: ApprovalRequestStatus.PENDING,
      requestedById: userId,
    }),
    // Approved today
    coll.countDocuments({
      status: ApprovalRequestStatus.FULLY_APPROVED,
      executedAt: { $gte: today },
    }),
    // Rejected today
    coll.countDocuments({
      status: ApprovalRequestStatus.REJECTED,
      updatedAt: { $gte: today },
    }),
  ]);

  return {
    pendingMyApprovalCount,
    myRequestsPendingCount,
    approvedTodayCount,
    rejectedTodayCount,
  };
}

// ---------------------------------------------------------------------------
// Entity Lock Queries
// ---------------------------------------------------------------------------

export async function findPendingRequestByEntity(
  entityType: string,
  entityId: string
): Promise<ApprovalRequest | null> {
  const coll = getRequestsCollection();
  if (!coll) return null;

  return coll.findOne({
    targetEntityType: entityType,
    targetEntityId: entityId,
    status: ApprovalRequestStatus.PENDING,
  } as any);
}

export async function findPendingRequestsByEntities(
  entityType: string,
  entityIds: string[]
): Promise<ApprovalRequest[]> {
  const coll = getRequestsCollection();
  if (!coll || entityIds.length === 0) return [];

  return coll
    .find({
      targetEntityType: entityType,
      targetEntityId: { $in: entityIds },
      status: ApprovalRequestStatus.PENDING,
    } as any)
    .toArray();
}
