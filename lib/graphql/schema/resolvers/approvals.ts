
import { ObjectId } from "mongodb";
import { GraphQLError } from "graphql";
import type { GraphQLContext } from "@/lib/graphql/context";
import { pubsub, EVENTS } from "@/lib/graphql/pubsub";
import {
  ApprovalRequestStatus,
  ApprovalRequestType,
  ApprovalVoteAction,
  type ApprovalRequest,
  type ApprovalConfig,
} from "@/lib/approval/types";
import {
  getApprovalConfig,
  getAllApprovalConfigs,
  updateApprovalConfig,
} from "@/lib/approval/config";
import {
  findApprovalRequestById,
  findApprovalRequests,
  findPendingRequestByEntity,
  getApprovalStats,
} from "@/lib/approval/mongo-store";
import {
  createRequest,
  approveRequest,
  rejectRequest,
  cancelRequest,
} from "@/lib/approval/service";
import {
  validateCanVote,
  validateCanCancel,
  getNextLevel,
} from "@/lib/approval/validators";
import { getEntityLockMetadata } from "@/lib/approval/redis-lock";
import { prisma } from "@/lib/db/prisma";

// Helper to map MongoDB doc to GraphQL type
export function mapApprovalRequest(doc: ApprovalRequest): any {
  return {
    id: doc._id.toString(),
    type: doc.type,
    status: doc.status,
    targetEntityType: doc.targetEntityType,
    targetEntityId: doc.targetEntityId,
    payload: doc.payload,
    payloadHash: doc.payloadHash,
    requestedById: doc.requestedById,
    requestedBy: doc.requestedBy,
    requestedAt: doc.requestedAt.toISOString(),
    currentLevel: doc.currentLevel,
    requiredLevels: doc.requiredLevels,
    expiresAt: doc.expiresAt.toISOString(),
    executedAt: doc.executedAt?.toISOString() ?? null,
    executionResult: doc.executionResult,
    executionError: doc.executionError,
    votes: doc.votes.map((v) => ({
      id: v._id.toString(),
      approverId: v.approverId,
      approver: v.approver,
      level: v.level,
      action: v.action,
      note: v.note,
      createdAt: v.createdAt.toISOString(),
    })),
    history: doc.history.map((h) => ({
      id: h._id.toString(),
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      actorId: h.actorId,
      action: h.action,
      level: h.level,
      reason: h.reason,
      createdAt: h.createdAt.toISOString(),
    })),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function mapApprovalConfig(doc: ApprovalConfig): any {
  return {
    id: doc._id?.toString() ?? doc.type,
    type: doc.type,
    requiredLevels: doc.requiredLevels,
    expiryHours: doc.expiryHours,
    isActive: doc.isActive,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export const approvalsResolvers = {
  Query: {
    async approvalRequests(
      _: unknown,
      args: {
        status?: ApprovalRequestStatus;
        type?: ApprovalRequestType;
        limit?: number;
        offset?: number;
      },
      context: GraphQLContext
    ) {
      const { requests, total } = await findApprovalRequests({
        status: args.status,
        type: args.type,
        limit: args.limit,
        offset: args.offset,
      });

      return {
        requests: requests.map(mapApprovalRequest),
        total,
        limit: args.limit ?? 20,
        offset: args.offset ?? 0,
      };
    },

    async approvalRequest(
      _: unknown,
      args: { id: string },
      context: GraphQLContext
    ) {
      const doc = await findApprovalRequestById(args.id);
      return doc ? mapApprovalRequest(doc) : null;
    },

    async myPendingApprovals(_: unknown, __: unknown, context: GraphQLContext) {
      const userId = context.adminUserId!;

      // Find all PENDING requests where the user hasn't voted yet
      // and is not the maker
      const { requests } = await findApprovalRequests({
        status: ApprovalRequestStatus.PENDING,
        limit: 100,
      });

      // Filter out requests where user is maker or already voted
      const filtered = requests.filter((r) => {
        if (String(r.requestedById) === String(userId)) return false;
        if (r.votes.some((v) => String(v.approverId) === String(userId))) return false;
        return true;
      });

      return filtered.map(mapApprovalRequest);
    },

    async myApprovalRequests(_: unknown, __: unknown, context: GraphQLContext) {
      const userId = context.adminUserId!;

      const { requests } = await findApprovalRequests({
        requestedById: userId.toString(),
        limit: 100,
      });

      return requests.map(mapApprovalRequest);
    },

    async approvalStats(_: unknown, __: unknown, context: GraphQLContext) {
      const userId = context.adminUserId!;

      const stats = await getApprovalStats(userId.toString());
      return stats;
    },

    async entityPendingApproval(
      _: unknown,
      args: { entityType: string; entityId: string },
      context: GraphQLContext
    ) {
      // Fast path: if Redis has no lock, skip MongoDB entirely — most entities are unlocked
      const metadata = await getEntityLockMetadata(args.entityType, args.entityId);
      if (!metadata) return null;

      // Locked — fetch full document from MongoDB to satisfy non-null schema fields
      const doc = await findPendingRequestByEntity(args.entityType, args.entityId);
      return doc ? mapApprovalRequest(doc) : null;
    },

    async approvalConfig(
      _: unknown,
      args: { type: ApprovalRequestType },
      context: GraphQLContext
    ) {
      const config = await getApprovalConfig(args.type);
      return mapApprovalConfig(config);
    },

    async approvalConfigs(_: unknown, __: unknown, context: GraphQLContext) {
      const configs = await getAllApprovalConfigs();
      return configs.map(mapApprovalConfig);
    },
  },

  Mutation: {
    async createApprovalRequest(
      _: unknown,
      args: {
        type: ApprovalRequestType;
        targetEntityType?: string | null;
        targetEntityId?: string | null;
        payload: unknown;
      },
      context: GraphQLContext
    ) {
      const userId = context.adminUserId!;

      const adminUser = context.adminUser;

      const request = await createRequest({
        type: args.type,
        targetEntityType: args.targetEntityType,
        targetEntityId: args.targetEntityId,
        payload: args.payload,
        requestedById: userId.toString(),
        requestedBy: {
          name: adminUser?.name ?? null,
          email: adminUser?.email ?? "",
        },
        userHasPermission: true, // Authorization enforced by @auth directive
      });

      const mapped = mapApprovalRequest(request);

      await pubsub.publish("APPROVAL_REQUEST_UPDATED", {
        approvalRequestUpdated: mapped,
      });

      // Publish targeted update for entity lock badges
      if (request.targetEntityType && request.targetEntityId) {
        await pubsub.publish(
          `APPROVAL_REQUEST_UPDATED:${request.targetEntityType}:${request.targetEntityId}`,
          { entityApprovalUpdated: mapped }
        );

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

      // Publish stats update for all subscribers
      const stats = await getApprovalStats(userId.toString());
      await pubsub.publish("APPROVAL_STATS_UPDATED", {
        myApprovalStatsUpdated: stats,
      });

      return mapped;
    },

    async approveRequest(
      _: unknown,
      args: { id: string; note?: string | null },
      context: GraphQLContext
    ) {
      const userId = context.adminUserId!;

      const adminUser = context.adminUser;

      const request = await approveRequest({
        requestId: args.id,
        approverId: userId.toString(),
        approver: {
          name: adminUser?.name ?? null,
          email: adminUser?.email ?? "",
        },
        approverHasPermission: true,
        note: args.note,
      });

      const mapped = mapApprovalRequest(request);

      await pubsub.publish("APPROVAL_REQUEST_UPDATED", {
        approvalRequestUpdated: mapped,
      });

      // Publish targeted update for entity lock badges
      if (request.targetEntityType && request.targetEntityId) {
        await pubsub.publish(
          `APPROVAL_REQUEST_UPDATED:${request.targetEntityType}:${request.targetEntityId}`,
          { entityApprovalUpdated: mapped }
        );

        // Publish table-level lock update (lock released on final approval, else updated)
        if (request.status === "PENDING") {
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
        } else {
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
      }

      // Publish stats update for all subscribers
      const stats = await getApprovalStats(userId.toString());
      await pubsub.publish("APPROVAL_STATS_UPDATED", {
        myApprovalStatsUpdated: stats,
      });

      return mapped;
    },

    async rejectApprovalRequest(
      _: unknown,
      args: { id: string; reason: string },
      context: GraphQLContext
    ) {
      const userId = context.adminUserId!;

      const adminUser = context.adminUser;

      const request = await rejectRequest({
        requestId: args.id,
        approverId: userId.toString(),
        approver: {
          name: adminUser?.name ?? null,
          email: adminUser?.email ?? "",
        },
        approverHasPermission: true,
        reason: args.reason,
      });

      const mapped = mapApprovalRequest(request);

      await pubsub.publish("APPROVAL_REQUEST_UPDATED", {
        approvalRequestUpdated: mapped,
      });

      // Publish targeted update for entity lock badges
      if (request.targetEntityType && request.targetEntityId) {
        await pubsub.publish(
          `APPROVAL_REQUEST_UPDATED:${request.targetEntityType}:${request.targetEntityId}`,
          { entityApprovalUpdated: mapped }
        );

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

      // Publish stats update for all subscribers
      const stats = await getApprovalStats(userId.toString());
      await pubsub.publish("APPROVAL_STATS_UPDATED", {
        myApprovalStatsUpdated: stats,
      });

      return mapped;
    },

    async cancelApprovalRequest(
      _: unknown,
      args: { id: string },
      context: GraphQLContext
    ) {
      const userId = context.adminUserId!;

      const request = await cancelRequest({
        requestId: args.id,
        userId: userId.toString(),
      });

      const mapped = mapApprovalRequest(request);

      await pubsub.publish("APPROVAL_REQUEST_UPDATED", {
        approvalRequestUpdated: mapped,
      });

      // Publish targeted update for entity lock badges
      if (request.targetEntityType && request.targetEntityId) {
        await pubsub.publish(
          `APPROVAL_REQUEST_UPDATED:${request.targetEntityType}:${request.targetEntityId}`,
          { entityApprovalUpdated: mapped }
        );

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

      // Publish stats update for all subscribers
      const stats = await getApprovalStats(userId.toString());
      await pubsub.publish("APPROVAL_STATS_UPDATED", {
        myApprovalStatsUpdated: stats,
      });

      return mapped;
    },

    async updateApprovalConfig(
      _: unknown,
      args: {
        type: ApprovalRequestType;
        requiredLevels?: number;
        expiryHours?: number;
        isActive?: boolean;
      },
      context: GraphQLContext
    ) {
      const userId = context.adminUserId!;

      const config = await getApprovalConfig(ApprovalRequestType.APPROVAL_CONFIG_UPDATE);

      if (config.isActive) {
        const request = await createRequest({
          type: ApprovalRequestType.APPROVAL_CONFIG_UPDATE,
          targetEntityType: "ApprovalConfig",
          targetEntityId: args.type,
          payload: {
            type: args.type,
            updates: {
              requiredLevels: args.requiredLevels,
              expiryHours: args.expiryHours,
              isActive: args.isActive,
            },
          },
          requestedById: userId.toString(),
          requestedBy: {
            name: context.adminUser?.name ?? null,
            email: context.adminUser?.email ?? "",
          },
          userHasPermission: true,
        });

        throw new GraphQLError(
          `This action requires ${config.requiredLevels} approval level(s) and has been submitted for review. ` +
            `Request ID: ${request._id.toString()}. It will expire in ${config.expiryHours} hours.`,
          { extensions: { code: "APPROVAL_REQUIRED", requestId: request._id.toString() } }
        );
      }

      const updated = await updateApprovalConfig(args.type, {
        requiredLevels: args.requiredLevels,
        expiryHours: args.expiryHours,
        isActive: args.isActive,
      });

      return mapApprovalConfig(updated);
    },
  },

  Subscription: {
    approvalRequestUpdated: {
      subscribe: () => pubsub.asyncIterator(["APPROVAL_REQUEST_UPDATED"]),
    },
    myApprovalStatsUpdated: {
      subscribe: () => pubsub.asyncIterator(["APPROVAL_STATS_UPDATED"]),
    },
    entityApprovalUpdated: {
      subscribe: (
        _: unknown,
        args: { entityType: string; entityId: string }
      ) =>
        pubsub.asyncIterator([
          `APPROVAL_REQUEST_UPDATED:${args.entityType}:${args.entityId}`,
        ]),
    },
    entityTypeLocksUpdated: {
      subscribe: (_: unknown, args: { entityType: string }) =>
        pubsub.asyncIterator([
          `${EVENTS.ENTITY_TYPE_LOCKS_UPDATED}:${args.entityType}`,
        ]),
    },
  },
};
