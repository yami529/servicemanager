import { prisma } from "@/lib/db/prisma";
import { pubsub, EVENTS } from "@/lib/graphql/pubsub";
import { GraphQLError } from "graphql";
import { ApprovalRequestType } from "@/lib/approval/types";
import { checkApprovalRequired } from "@/lib/approval/server-guard";

export const migrationResolvers = {
  Query: {
    async migrations() {
      const migrations = await prisma.migration.findMany({
        include: {
          sourceConnection: true,
        },
        orderBy: { createdAt: "desc" },
        take: 500,
      });

      return migrations.map((m: any) => ({
        id: m.id,
        name: m.name,
        description: m.description,
        sourceConnectionId: m.sourceConnectionId,
        sourceConnectionName: m.sourceConnection.name,
        sourceQuery: m.sourceQuery,
        targetTable: m.targetTable,
        targetInsertQuery: m.targetInsertQuery,
        status: m.status,
        lastRunAt: m.lastRunAt ? m.lastRunAt.toISOString() : null,
        lastRunSuccess: m.lastRunSuccess,
        lastRunMessage: m.lastRunMessage,
        lastRunRowsAffected: m.lastRunRowsAffected,
        createdAt: m.createdAt.toISOString(),
        updatedAt: m.updatedAt.toISOString(),
        isRecurring: m.isRecurring ?? false,
        cronExpression: m.cronExpression ?? null,
        nextRunAt: m.nextRunAt ? m.nextRunAt.toISOString() : null,
      }));
    },
    async migration(_parent: unknown, args: { id: string }) {
      const id = parseInt(args.id, 10);
      const m = await prisma.migration.findUnique({
        where: { id },
        include: {
          sourceConnection: true,
        },
      });
      if (!m) return null;

      return {
        id: m.id,
        name: m.name,
        description: m.description,
        sourceConnectionId: m.sourceConnectionId,
        sourceConnectionName: m.sourceConnection.name,
        sourceQuery: m.sourceQuery,
        targetTable: m.targetTable,
        targetInsertQuery: m.targetInsertQuery,
        status: m.status,
        lastRunAt: m.lastRunAt ? m.lastRunAt.toISOString() : null,
        lastRunSuccess: m.lastRunSuccess,
        lastRunMessage: m.lastRunMessage,
        lastRunRowsAffected: m.lastRunRowsAffected,
        createdAt: m.createdAt.toISOString(),
        updatedAt: m.updatedAt.toISOString(),
        isRecurring: m.isRecurring ?? false,
        cronExpression: m.cronExpression ?? null,
        nextRunAt: m.nextRunAt ? m.nextRunAt.toISOString() : null,
      };
    },
  },
  Mutation: {
    async createMigration(
      _parent: unknown,
      args: {
        input: {
          name: string;
          description?: string;
          sourceConnectionId: number;
          sourceQuery: string;
          targetTable: string;
          targetInsertQuery: string;
        };
      },
    ) {
      const m = await prisma.migration.create({
        data: {
          name: args.input.name.trim(),
          description: args.input.description?.trim(),
          sourceConnectionId: args.input.sourceConnectionId,
          sourceQuery: args.input.sourceQuery.trim(),
          targetTable: args.input.targetTable.trim(),
          targetInsertQuery: args.input.targetInsertQuery.trim(),
        },
        include: {
          sourceConnection: true,
        },
      });

      void pubsub.publish(EVENTS.MIGRATION_UPDATED, {});
      return {
        id: m.id,
        name: m.name,
        description: m.description,
        sourceConnectionId: m.sourceConnectionId,
        sourceConnectionName: m.sourceConnection.name,
        sourceQuery: m.sourceQuery,
        targetTable: m.targetTable,
        targetInsertQuery: m.targetInsertQuery,
        status: m.status,
        createdAt: m.createdAt.toISOString(),
        updatedAt: m.updatedAt.toISOString(),
        lastRunAt: m.lastRunAt ? m.lastRunAt.toISOString() : null,
        lastRunSuccess: m.lastRunSuccess,
        lastRunMessage: m.lastRunMessage,
        lastRunRowsAffected: m.lastRunRowsAffected,
        isRecurring: m.isRecurring ?? false,
        cronExpression: m.cronExpression ?? null,
        nextRunAt: m.nextRunAt ? m.nextRunAt.toISOString() : null,
      };
    },
    async updateMigration(
      _parent: unknown,
      args: {
        id: string;
        input: {
          name: string;
          description?: string;
          sourceConnectionId: number;
          sourceQuery: string;
          targetTable: string;
          targetInsertQuery: string;
        };
      },
    ) {
      const id = parseInt(args.id, 10);

      const m = await prisma.migration.update({
        where: { id },
        data: {
          name: args.input.name.trim(),
          description: args.input.description?.trim(),
          sourceConnectionId: args.input.sourceConnectionId,
          sourceQuery: args.input.sourceQuery.trim(),
          targetTable: args.input.targetTable.trim(),
          targetInsertQuery: args.input.targetInsertQuery.trim(),
        },
        include: {
          sourceConnection: true,
        },
      });

      return {
        id: m.id,
        name: m.name,
        description: m.description,
        sourceConnectionId: m.sourceConnectionId,
        sourceConnectionName: m.sourceConnection.name,
        sourceQuery: m.sourceQuery,
        targetTable: m.targetTable,
        targetInsertQuery: m.targetInsertQuery,
        status: m.status,
        createdAt: m.createdAt.toISOString(),
        updatedAt: m.updatedAt.toISOString(),
        lastRunAt: m.lastRunAt ? m.lastRunAt.toISOString() : null,
        lastRunSuccess: m.lastRunSuccess,
        lastRunMessage: m.lastRunMessage,
        lastRunRowsAffected: m.lastRunRowsAffected,
        isRecurring: m.isRecurring ?? false,
        cronExpression: m.cronExpression ?? null,
        nextRunAt: m.nextRunAt ? m.nextRunAt.toISOString() : null,
      };
    },
    async deleteMigration(_parent: unknown, args: { id: string }) {
      const id = parseInt(args.id, 10);
      await prisma.migration.delete({ where: { id } });
      void pubsub.publish(EVENTS.MIGRATION_UPDATED, {});
      return true;
    },
    async runMigration(
      _parent: unknown,
      args: {
        id: string;
        duplicateStrategy?:
          | "FAIL_ON_DUPLICATE"
          | "SKIP_DUPLICATES"
          | "UPDATE_EXISTING";
      },
      context: any,
    ) {
      const id = parseInt(args.id, 10);
      const duplicateStrategy =
        args.duplicateStrategy ?? "FAIL_ON_DUPLICATE";

      const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.DATABASE_MIGRATION,
        { id: args.id, duplicateStrategy },
        context.adminUserId?.toString() ?? "",
        context.adminUser?.name ?? null,
        context.adminUser?.email ?? "",
        "Migration",
        args.id
      );
      if (approvalCheck.approvalRequired) {
        throw new GraphQLError(approvalCheck.message!, {
          extensions: { code: "APPROVAL_REQUIRED", requestId: approvalCheck.approvalRequest._id.toString() },
        });
      }

      const { executeMigration } = await import("@/lib/services/migration-executor");
      return executeMigration(id, duplicateStrategy);
    },
  },
};
