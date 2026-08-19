import { prisma } from "@/lib/db/prisma";
import type { GraphQLContext } from "@/lib/graphql/context";
import { CheckbookRequestStatus } from "@prisma/client";
import { PushNotificationService } from "@/lib/services/push-notification";
import { assertEntityNotLocked } from "@/lib/approval/check-lock";
import { getApprovalConfig } from "@/lib/approval/config";
import { createRequest } from "@/lib/approval/service";
import { ApprovalRequestType } from "@/lib/approval/types";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { GraphQLError } from "graphql";
import { badInput, notFound } from "@/lib/graphql/errors";

export const checkbookRequestResolvers = {
  CheckbookRequest: {
    // Field resolver for mobile user
    async mobileUser(parent: any, _args: any, context: GraphQLContext) {
      const user = await context.loaders.mobileUserById.load(parent.mobileUserId);

      if (!user) return null;

      return {
        id: user.id,
        context: user.context,
        username: user.username,
        phoneNumber: user.phoneNumber,
        customerNumber: user.customerNumber,
        isActive: user.isActive,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      };
    },

    // Field resolver for approved by user
    async approvedByUser(parent: any, _args: any, context: GraphQLContext) {
      if (!parent.approvedBy) return null;

      const user = await context.loaders.adminUserById.load(parent.approvedBy);

      if (!user) return null;

      return {
        id: user.id,
        email: user.email,
        name: user.name,
        isActive: user.isActive,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      };
    },
  },

  Query: {
    // Mobile user: Get their own checkbook requests
    async myCheckbookRequests(
      _: unknown,
      args: { status?: string; page?: number; pageSize?: number },
      context: GraphQLContext
    ) {
      const page = args.page || 1;
      const pageSize = args.pageSize || 20;

      const where: any = { mobileUserId: context.userId! };

      if (args.status) {
        where.status = args.status;
      }

      const [requests, total] = await Promise.all([
        prisma.checkbookRequest.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        prisma.checkbookRequest.count({ where }),
      ]);

      return {
        requests: requests.map((r: any) => ({
          ...r,
          id: r.id.toString(),
          requestedAt: r.requestedAt.toISOString(),
          approvedAt: r.approvedAt?.toISOString(),
          readyAt: r.readyAt?.toISOString(),
          collectedAt: r.collectedAt?.toISOString(),
          cancelledAt: r.cancelledAt?.toISOString(),
          rejectedAt: r.rejectedAt?.toISOString(),
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        })),
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
      };
    },

    // Mobile user: Get specific request (only if it's theirs)
    async myCheckbookRequest(
      _: unknown,
      args: { id: string },
      context: GraphQLContext
    ) {
      const request = await prisma.checkbookRequest.findFirst({
        where: {
          id: parseInt(args.id),
          mobileUserId: context.userId!,
        },
      });

      if (!request) {
        return null;
      }

      return {
        ...request,
        id: request.id.toString(),
        requestedAt: request.requestedAt.toISOString(),
        approvedAt: request.approvedAt?.toISOString(),
        readyAt: request.readyAt?.toISOString(),
        collectedAt: request.collectedAt?.toISOString(),
        cancelledAt: request.cancelledAt?.toISOString(),
        rejectedAt: request.rejectedAt?.toISOString(),
        createdAt: request.createdAt.toISOString(),
        updatedAt: request.updatedAt.toISOString(),
      };
    },

    // Admin: Get all checkbook requests with filters
    async checkbookRequests(
      _: unknown,
      args: {
        filter?: {
          status?: string;
          accountNumber?: string;
          mobileUserId?: number;
        };
        page?: number;
        pageSize?: number;
        search?: string;
        dateFrom?: string;
        dateTo?: string;
      },
      context: GraphQLContext
    ) {
      const page = args.page || 1;
      const pageSize = args.pageSize || 20;

      const where: any = {};

      if (args.filter?.status) {
        where.status = args.filter.status;
      }

      if (args.filter?.accountNumber) {
        where.accountNumber = args.filter.accountNumber;
      }

      if (args.filter?.mobileUserId) {
        where.mobileUserId = args.filter.mobileUserId;
      }

      if (args.dateFrom || args.dateTo) {
        where.requestedAt = {};
        if (args.dateFrom) {
          where.requestedAt.gte = new Date(args.dateFrom);
        }
        if (args.dateTo) {
          where.requestedAt.lte = new Date(args.dateTo);
        }
      }

      if (args.search) {
        where.OR = [
          { accountNumber: { contains: args.search, mode: "insensitive" } },
          { collectionPoint: { contains: args.search, mode: "insensitive" } },
          { mobileUser: { username: { contains: args.search, mode: "insensitive" } } },
          { mobileUser: { phoneNumber: { contains: args.search, mode: "insensitive" } } },
          { mobileUser: { customerNumber: { contains: args.search, mode: "insensitive" } } },
        ];
      }

      const [requests, total] = await Promise.all([
        prisma.checkbookRequest.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        prisma.checkbookRequest.count({ where }),
      ]);

      return {
        requests: requests.map((r: any) => ({
          ...r,
          id: r.id.toString(),
          requestedAt: r.requestedAt.toISOString(),
          approvedAt: r.approvedAt?.toISOString(),
          readyAt: r.readyAt?.toISOString(),
          collectedAt: r.collectedAt?.toISOString(),
          cancelledAt: r.cancelledAt?.toISOString(),
          rejectedAt: r.rejectedAt?.toISOString(),
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        })),
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
      };
    },

    // Admin: Get specific checkbook request
    async checkbookRequest(_: unknown, args: { id: string }, context: GraphQLContext) {
      const request = await prisma.checkbookRequest.findUnique({
        where: { id: parseInt(args.id) },
      });

      if (!request) {
        return null;
      }

      return {
        ...request,
        id: request.id.toString(),
        requestedAt: request.requestedAt.toISOString(),
        approvedAt: request.approvedAt?.toISOString(),
        readyAt: request.readyAt?.toISOString(),
        collectedAt: request.collectedAt?.toISOString(),
        cancelledAt: request.cancelledAt?.toISOString(),
        rejectedAt: request.rejectedAt?.toISOString(),
        createdAt: request.createdAt.toISOString(),
        updatedAt: request.updatedAt.toISOString(),
      };
    },

    // Admin: Get distinct collection points
    async checkbookRequestCollectionPoints(_: unknown, __: unknown, context: GraphQLContext) {
      const results = await prisma.checkbookRequest.findMany({
        select: { collectionPoint: true },
        distinct: ["collectionPoint"],
        orderBy: { collectionPoint: "asc" },
      });
      return results.map((r: any) => r.collectionPoint);
    },

    // Admin: Get checkbook request statistics
    async checkbookRequestStats(_: unknown, __: unknown, context: GraphQLContext) {
      const [total, ...statusCounts] = await Promise.all([
        prisma.checkbookRequest.count(),
        prisma.checkbookRequest.count({
          where: { status: CheckbookRequestStatus.PENDING },
        }),
        prisma.checkbookRequest.count({
          where: { status: CheckbookRequestStatus.APPROVED },
        }),
        prisma.checkbookRequest.count({
          where: { status: CheckbookRequestStatus.READY_FOR_COLLECTION },
        }),
        prisma.checkbookRequest.count({
          where: { status: CheckbookRequestStatus.COLLECTED },
        }),
        prisma.checkbookRequest.count({
          where: { status: CheckbookRequestStatus.CANCELLED },
        }),
        prisma.checkbookRequest.count({
          where: { status: CheckbookRequestStatus.REJECTED },
        }),
      ]);

      return {
        total,
        PENDING: statusCounts[0],
        APPROVED: statusCounts[1],
        READY_FOR_COLLECTION: statusCounts[2],
        COLLECTED: statusCounts[3],
        CANCELLED: statusCounts[4],
        REJECTED: statusCounts[5],
      };
    },


  },

  Mutation: {
    // Mobile user: Create a checkbook request
    async createCheckbookRequest(
      _: unknown,
      args: {
        input: {
          accountNumber: string;
          numberOfCheckbooks?: number;
          collectionPoint: string;
          notes?: string;
        };
      },
      context: GraphQLContext
    ) {
      // Verify the account belongs to the user
      const account = await prisma.mobileUserAccount.findFirst({
        where: {
          mobileUserId: context.userId!,
          accountNumber: args.input.accountNumber,
        },
      });

      if (!account) {
        notFound("Account");
      }

      const request = await prisma.checkbookRequest.create({
        data: {
          mobileUserId: context.userId!,
          accountNumber: args.input.accountNumber,
          numberOfCheckbooks: args.input.numberOfCheckbooks || 1,
          collectionPoint: args.input.collectionPoint,
          notes: args.input.notes,
          status: CheckbookRequestStatus.PENDING,
        },
      });

      return {
        ...request,
        id: request.id.toString(),
        requestedAt: request.requestedAt.toISOString(),
        approvedAt: request.approvedAt?.toISOString(),
        readyAt: request.readyAt?.toISOString(),
        collectedAt: request.collectedAt?.toISOString(),
        cancelledAt: request.cancelledAt?.toISOString(),
        rejectedAt: request.rejectedAt?.toISOString(),
        createdAt: request.createdAt.toISOString(),
        updatedAt: request.updatedAt.toISOString(),
      };
    },

    // Mobile user: Cancel their own checkbook request
    async cancelMyCheckbookRequest(
      _: unknown,
      args: { id: string },
      context: GraphQLContext
    ) {
      const existingRequest = await prisma.checkbookRequest.findFirst({
        where: {
          id: parseInt(args.id),
          mobileUserId: context.userId!,
        },
      });

      if (!existingRequest) {
        notFound("Checkbook request");
      }
      if (!existingRequest) notFound("Checkbook request");

      // Only allow cancellation if status is PENDING
      if (existingRequest.status !== CheckbookRequestStatus.PENDING) {
        badInput("Can only cancel pending requests");
      }

      const updated = await prisma.checkbookRequest.update({
        where: { id: parseInt(args.id) },
        data: {
          status: CheckbookRequestStatus.CANCELLED,
          cancelledAt: new Date(),
        },
      });

      return {
        ...updated,
        id: updated.id.toString(),
        requestedAt: updated.requestedAt.toISOString(),
        approvedAt: updated.approvedAt?.toISOString(),
        readyAt: updated.readyAt?.toISOString(),
        collectedAt: updated.collectedAt?.toISOString(),
        cancelledAt: updated.cancelledAt?.toISOString(),
        rejectedAt: updated.rejectedAt?.toISOString(),
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      };
    },

    // Admin: Update checkbook request
    async updateCheckbookRequest(
      _: unknown,
      args: {
        id: string;
        input: {
          status?: string;
          numberOfCheckbooks?: number;
          collectionPoint?: string;
          notes?: string;
          rejectionReason?: string;
        };
      },
      context: GraphQLContext
    ) {
      // Check for pending approval lock
      await assertEntityNotLocked("CheckbookRequest", args.id);

      const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.CHECKBOOK_REQUEST_UPDATE,
        args,
        context.adminUserId!.toString(),
        context.adminUser!.name ?? null,
        context.adminUser!.email,
        "CheckbookRequest",
        args.id
      );
      if (approvalCheck.approvalRequired) {
        throw new GraphQLError(approvalCheck.message!, {
          extensions: { code: "APPROVAL_REQUIRED", requestId: approvalCheck.approvalRequest._id.toString() },
        });
      }

      const existingRequest = await prisma.checkbookRequest.findUnique({
        where: { id: parseInt(args.id) },
      });

      if (!existingRequest) {
        notFound("Checkbook request");
      }

      const updateData: any = {};

      if (args.input.status !== undefined) {
        updateData.status = args.input.status;

        // Set timestamp fields based on status
        if (args.input.status === CheckbookRequestStatus.APPROVED) {
          updateData.approvedAt = new Date();
          updateData.approvedBy = context.adminId!;
        } else if (
          args.input.status === CheckbookRequestStatus.READY_FOR_COLLECTION
        ) {
          updateData.readyAt = new Date();
        } else if (args.input.status === CheckbookRequestStatus.COLLECTED) {
          updateData.collectedAt = new Date();
        } else if (args.input.status === CheckbookRequestStatus.CANCELLED) {
          updateData.cancelledAt = new Date();
        } else if (args.input.status === CheckbookRequestStatus.REJECTED) {
          updateData.rejectedAt = new Date();
        }
      }

      if (args.input.numberOfCheckbooks !== undefined) {
        updateData.numberOfCheckbooks = args.input.numberOfCheckbooks;
      }

      if (args.input.collectionPoint !== undefined) {
        updateData.collectionPoint = args.input.collectionPoint;
      }

      if (args.input.notes !== undefined) {
        updateData.notes = args.input.notes;
      }

      if (args.input.rejectionReason !== undefined) {
        updateData.rejectionReason = args.input.rejectionReason;
      }

      const updated = await prisma.checkbookRequest.update({
        where: { id: parseInt(args.id) },
        data: updateData,
      });

      // Send push notification on status change
      if (args.input.status) {
        const statusesToNotify = [
          CheckbookRequestStatus.APPROVED,
          CheckbookRequestStatus.READY_FOR_COLLECTION,
          CheckbookRequestStatus.REJECTED,
        ];

        if ((statusesToNotify as CheckbookRequestStatus[]).includes(args.input.status as CheckbookRequestStatus)) {
          try {
            await PushNotificationService.sendCheckbookStatusUpdate(
              updated.mobileUserId,
              args.input.status,
              updated.id.toString()
            );
          } catch (error) {
            console.error("Failed to send push notification:", error);
            // Don't fail the mutation if notification fails
          }
        }
      }

      return {
        ...updated,
        id: updated.id.toString(),
        requestedAt: updated.requestedAt.toISOString(),
        approvedAt: updated.approvedAt?.toISOString(),
        readyAt: updated.readyAt?.toISOString(),
        collectedAt: updated.collectedAt?.toISOString(),
        cancelledAt: updated.cancelledAt?.toISOString(),
        rejectedAt: updated.rejectedAt?.toISOString(),
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      };
    },


  },
};
