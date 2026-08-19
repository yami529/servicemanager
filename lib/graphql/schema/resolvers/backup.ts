import { backupService } from "@/lib/services/backup";
import type { GraphQLContext } from "@/lib/graphql/context";
import { AuditStatus, AuditUserType, auditLogger, AuditEventType } from "@/lib/audit";
import { GraphQLError } from "graphql";
import { prisma } from "@/lib/db/prisma";
import { jobWorker } from "@/lib/services/background/job-worker";
import { forbidden, unauthorized } from "@/lib/graphql/errors";
import { ApprovalRequestType } from "@/lib/approval/types";
import { checkApprovalRequired } from "@/lib/approval/server-guard";

function requireAdminContext(ctx: GraphQLContext) {
    const context = ctx.auth?.context;
    if (context !== AuditUserType.ADMIN && context !== "ADMIN_WEB") {
        forbidden();
    }
}

function getUserContext(ctx: GraphQLContext) {
    const userId = ctx.auth?.userId;
    const adminUser = ctx.adminUser;

    if (!userId) {
        unauthorized();
    }
    if (!userId) unauthorized();

    // Extract user info from admin user object or use defaults
    const email = adminUser?.email || "unknown";
    const name = adminUser?.name || `User ${userId}`;

    return {
        userId: userId.toString(),
        email,
        name
    };
}

export const backupResolvers = {
    Query: {
        async backups(_parent: unknown, _args: unknown, _ctx: GraphQLContext) {
            return await backupService.listBackups();
        },

        async restoreJobStatus(_parent: unknown, args: { jobId: string }, _ctx: GraphQLContext) {
            const job = await prisma.backgroundJob.findUnique({ where: { id: args.jobId } });
            if (!job) {
                throw new GraphQLError("Restore job not found", { extensions: { code: "NOT_FOUND" } });
            }

            const payload = job.payload as any;

            return {
                jobId: job.id,
                status: job.status,
                result: payload.result ?? null,
                error: job.lastError ?? null,
                createdAt: job.createdAt.toISOString(),
                updatedAt: job.updatedAt.toISOString(),
            };
        },
    },

    Mutation: {
        async createBackup(_parent: unknown, _args: unknown, ctx: GraphQLContext) {
            const userContext = getUserContext(ctx);
            const result = await backupService.createBackup(userContext);

            // Log backup creation
            await auditLogger.log({
                eventType: AuditEventType.SYSTEM_BACKUP_CREATE,
                userId: ctx.adminUserId,
                username: userContext.email,
                userType: AuditUserType.ADMIN,
                action: "create",
                entityType: "backup",
                entityId: result.filename,
                entityName: result.filename,
                status: AuditStatus.SUCCESS,
                details: {
                    filename: result.filename,
                    createdBy: userContext.name,
                    totalTables: result.tables.length,
                    totalRows: result.totalRows,
                },
            });

            // Return backup info from MinIO metadata
            const backups = await backupService.listBackups();
            const backup = backups.find(b => b.filename === result.filename);

            if (!backup) throw new GraphQLError("Backup created but not found in storage", {
                extensions: { code: "BACKUP_NOT_FOUND" },
            });

            return {
                filename: result.filename,
                tables: result.tables,
                totalRows: result.totalRows,
                sizeBytes: backup.sizeBytes,
                createdAt: backup.createdAt,
            };
        },

        async testBackup(_parent: unknown, args: { filename: string }, _ctx: GraphQLContext) {
            const result = await backupService.testBackup(args.filename);

            return {
                valid: result.valid,
                message: result.message,
                fileSize: result.details?.fileSize?.toString(),
                hasSchema: result.details?.hasSchema,
                hasData: result.details?.hasData,
                isPgDump: result.details?.isPgDump,
                backupVersion: result.details?.backupVersion,
                currentVersion: result.details?.currentVersion,
                versionMatch: result.details?.versionMatch,
                versionWarning: result.details?.versionWarning,
            };
        },

        async restoreBackup(_parent: unknown, args: { filename: string }, ctx: GraphQLContext) {
            const userContext = getUserContext(ctx);

            const approvalCheck = await checkApprovalRequired(
                ApprovalRequestType.BACKUP_RESTORE,
                { filename: args.filename, userId: ctx.adminUserId?.toString(), userEmail: userContext.email, userName: userContext.name },
                ctx.adminUserId?.toString() ?? "",
                userContext.name ?? null,
                userContext.email ?? ""
            );
            if (approvalCheck.approvalRequired) {
                throw new GraphQLError(approvalCheck.message!, {
                    extensions: { code: "APPROVAL_REQUIRED", requestId: approvalCheck.approvalRequest._id.toString() },
                });
            }

            const jobId = await jobWorker.enqueue(
                "RESTORE_BACKUP",
                {
                    filename: args.filename,
                    userId: ctx.adminUserId?.toString(),
                    userEmail: userContext.email,
                    userName: userContext.name,
                },
                { priority: 10, maxAttempts: 1 }
            );

            const job = await prisma.backgroundJob.findUnique({ where: { id: jobId } });

            return {
                jobId,
                status: job!.status,
                result: null,
                error: null,
                createdAt: job!.createdAt.toISOString(),
                updatedAt: job!.updatedAt.toISOString(),
            };
        },

        async verifyBackup(_parent: unknown, args: { filename: string }, ctx: GraphQLContext) {
            const userContext = getUserContext(ctx);

            try {
                const result = await backupService.verifyBackup(args.filename);

                // Log verification
                await auditLogger.log({
                    eventType: AuditEventType.SYSTEM_BACKUP_TEST,
                    userId: ctx.adminUserId,
                    username: userContext.email,
                    userType: AuditUserType.ADMIN,
                    action: "verify",
                    entityType: "backup",
                    entityId: args.filename,
                    entityName: args.filename,
                    status: result.verified ? AuditStatus.SUCCESS : AuditStatus.FAILURE,
                    details: {
                        filename: args.filename,
                        verified: result.verified,
                        sourceTableCount: result.sourceTableCount,
                        backupTableCount: result.backupTableCount,
                        duration: result.duration,
                        matchedTables: result.tables.filter((t: any) => t.match).length,
                        mismatchedTables: result.tables.filter((t: any) => !t.match).length,
                        errors: result.errors,
                    },
                });

                return result;
            } catch (error: any) {
                // Log failed verification
                await auditLogger.log({
                    eventType: AuditEventType.SYSTEM_BACKUP_TEST,
                    userId: ctx.adminUserId,
                    username: userContext.email,
                    userType: AuditUserType.ADMIN,
                    action: "verify",
                    entityType: "backup",
                    entityId: args.filename,
                    entityName: args.filename,
                    status: AuditStatus.FAILURE,
                    details: {
                        filename: args.filename,
                        error: error.message,
                    },
                });

                throw new GraphQLError(error.message || "Failed to verify backup", {
                    extensions: { code: "BACKUP_VERIFY_FAILED" },
                });
            }
        },

        async deleteBackup(_parent: unknown, args: { filename: string }, ctx: GraphQLContext) {
            const userContext = getUserContext(ctx);

            try {
                const success = await backupService.deleteBackup(args.filename);

                // Log backup deletion
                await auditLogger.log({
                    eventType: AuditEventType.SYSTEM_BACKUP_DELETE,
                    userId: ctx.adminUserId,
                    username: userContext.email,
                    userType: AuditUserType.ADMIN,
                    action: "delete",
                    entityType: "backup",
                    entityId: args.filename,
                    entityName: args.filename,
                    status: AuditStatus.SUCCESS,
                    details: {
                        filename: args.filename,
                        deletedBy: userContext.name,
                    },
                });

                return success;
            } catch (error: any) {
                // Log failed deletion
                await auditLogger.log({
                    eventType: AuditEventType.SYSTEM_BACKUP_DELETE,
                    userId: ctx.adminUserId,
                    username: userContext.email,
                    userType: AuditUserType.ADMIN,
                    action: "delete",
                    entityType: "backup",
                    entityId: args.filename,
                    entityName: args.filename,
                    status: AuditStatus.FAILURE,
                    details: {
                        filename: args.filename,
                        error: error.message,
                    },
                });

                throw new GraphQLError(error.message || "Failed to delete backup", {
                    extensions: {
                        code: "DELETE_FAILED",
                        filename: args.filename,
                    },
                });
            }
        },
    },
};
