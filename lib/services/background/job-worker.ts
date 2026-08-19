import { AuditStatus, AuditUserType } from '@/types/enums';
import { prisma } from "@/lib/db/prisma";
import { logsPubSub } from "@/lib/redis/logs-pubsub";

/**
 * Persistent Job Worker Service
 * 
 * Polls the BackgroundJob table and executes tasks reliably.
 * Supports retries and concurrency control using FOR UPDATE SKIP LOCKED.
 */

const WORKER_POLL_INTERVAL = parseInt(process.env.JOB_WORKER_POLL_INTERVAL || "5000"); // 5 seconds
const MAX_CONCURRENT_JOBS = parseInt(process.env.JOB_WORKER_CONCURRENCY || "5");

export class JobWorker {
    private isRunning = false;
    private interval: NodeJS.Timeout | null = null;
    private activeJobs = 0;

    start(): void {
        if (this.isRunning) return;
        this.isRunning = true;

        console.log("🚀 Starting Persistent Job Worker...");

        this.interval = setInterval(() => {
            void this.processJobs();
        }, WORKER_POLL_INTERVAL);

        // Initial run
        void this.processJobs();
    }

    stop(): void {
        if (this.interval) {
            clearInterval(this.interval);
            this.interval = null;
        }
        this.isRunning = false;
        console.log("✅ Job Worker stopped");
    }

    private async processJobs(): Promise<void> {
        if (this.activeJobs >= MAX_CONCURRENT_JOBS) return;

        try {
            // Use raw SQL for SKIP LOCKED which is necessary for reliable queueing
            // Prisma doesn't support SKIP LOCKED directly in findFirst yet
            const jobs = await prisma.$queryRawUnsafe<any[]>(`
        UPDATE "BackgroundJob"
        SET status = 'PROCESSING', "updatedAt" = NOW()
        WHERE id IN (
          SELECT id FROM "BackgroundJob"
          WHERE status = 'PENDING' AND "runAt" <= NOW()
          ORDER BY priority DESC, "createdAt" ASC
          FOR UPDATE SKIP LOCKED
          LIMIT ${MAX_CONCURRENT_JOBS - this.activeJobs}
        )
        RETURNING *
      `);

            if (jobs.length === 0) return;

            console.log(`🔄 JobWorker: Processing ${jobs.length} jobs...`);

            for (const job of jobs) {
                this.activeJobs++;
                void this.executeJob(job).finally(() => {
                    this.activeJobs--;
                    // After a job finishes, try to pick up another one immediately
                    void this.processJobs();
                });
            }
        } catch (error) {
            console.error("❌ JobWorker polling error:", error);
        }
    }

    private async executeJob(job: any): Promise<void> {
        console.log(`🛠 Executing job ${job.id} (${job.type})...`);

        try {
            switch (job.type) {
                case "BALANCE_SYNC": {
                    const { balanceSyncService } = await import("./balance-sync");
                    await balanceSyncService.syncAllUserBalances(job.payload.userId);
                    break;
                }

                case "ACCOUNT_BALANCE_SYNC": {
                    const { balanceSyncService } = await import("./balance-sync");
                    await balanceSyncService.syncSingleAccountBalance(
                        job.payload.accountNumber,
                        job.payload.userId
                    );
                    break;
                }

                case "ACCOUNT_DISCOVERY":
                    const { accountDiscoveryService } = await import("./account-discovery");
                    if (job.payload.pageToken) {
                        await accountDiscoveryService.processPaginationJob(job.payload);
                    } else {
                        await accountDiscoveryService.discoverForUserSync(job.payload.userId);
                    }
                    break;

                case "REPORT_EXPORT": {
                    const { handleReportExport } = await import("./report-export");
                    await handleReportExport(job);
                    break;
                }

                case "STATEMENT_REQUEST": {
                    const { handleStatementRequest } = await import("./statement-request");
                    await handleStatementRequest(job);
                    break;
                }

                case "RESTORE_BACKUP": {
                    const { backupService } = await import("@/lib/services/backup");
                    const { auditLogger, AuditEventType } = await import("@/lib/audit");
                    const { pubsub, EVENTS } = await import("@/lib/graphql/pubsub");
                    const userId = job.payload.userId ? parseInt(job.payload.userId) : undefined;
                    const now = () => new Date().toISOString();

                    const publishStatus = (status: string, result: any = null, error: string | null = null) =>
                        pubsub.publish(`${EVENTS.RESTORE_JOB_UPDATED}:${job.id}`, {
                            restoreJobUpdated: {
                                jobId: job.id,
                                status,
                                result,
                                error,
                                createdAt: job.createdAt instanceof Date ? job.createdAt.toISOString() : job.createdAt,
                                updatedAt: now(),
                            },
                        }).catch(() => {});

                    // Notify client that work has started
                    void publishStatus("PROCESSING");
                    console.log(`[JobWorker] Job ${job.id} moved to PROCESSING`);

                    let result;
                    try {
                        console.log(`[JobWorker] Starting restore for job ${job.id}`);
                        result = await backupService.restoreBackup(job.payload.filename, userId);
                        
                        if (!result.success) {
                            throw new Error(result.errors?.[0] || "Restoration failed");
                        }
                    } catch (restoreError: any) {
                        console.error(`[JobWorker] Restore job ${job.id} failed:`, restoreError);
                        void auditLogger.log({
                            eventType: AuditEventType.SYSTEM_BACKUP_RESTORE,
                            userId,
                            username: job.payload.userEmail,
                            userType: AuditUserType.ADMIN,
                            action: "restore",
                            entityType: "backup",
                            entityId: job.payload.filename,
                            entityName: job.payload.filename,
                            status: AuditStatus.FAILURE,
                            details: { filename: job.payload.filename, error: restoreError.message },
                        });
                        void publishStatus("FAILED", null, restoreError.message);
                        throw restoreError;
                    }

                    // Log success
                    void auditLogger.log({
                        eventType: AuditEventType.SYSTEM_BACKUP_RESTORE,
                        userId,
                        username: job.payload.userEmail,
                        userType: AuditUserType.ADMIN,
                        action: "restore",
                        entityType: "backup",
                        entityId: job.payload.filename,
                        entityName: job.payload.filename,
                        status: AuditStatus.SUCCESS,
                        details: {
                            filename: job.payload.filename,
                            totalRowsRestored: result.totalRowsRestored,
                            tablesProcessed: result.tables.length,
                            errorsCount: result.errors.length,
                        },
                    });

                    // CRITICAL: Publish COMPLETED status BEFORE trying to update DB
                    // During restore, the BackgroundJob table itself might have been dropped and recreated
                    // without the current job ID.
                    console.log(`[JobWorker] Restore complete for job ${job.id}, publishing COMPLETED`);
                    void publishStatus("COMPLETED", result);

                    // Attempt to update DB for record keeping, but don't fail if it's missing
                    try {
                        await prisma.backgroundJob.update({
                            where: { id: job.id },
                            data: {
                                status: "COMPLETED",
                                completedAt: new Date(),
                                payload: { ...job.payload, result },
                            },
                        });
                        console.log(`[JobWorker] Updated DB status for job ${job.id}`);
                    } catch (dbError) {
                        console.warn(`[JobWorker] Could not update DB status for job ${job.id} (Record likely missing after restore)`);
                    }

                    return;
                }

                default:
                    throw new Error(`Unknown job type: ${job.type}`);
            }

            // Mark as completed
            await prisma.backgroundJob.update({
                where: { id: job.id },
                data: {
                    status: "COMPLETED",
                    completedAt: new Date(),
                },
            });

            console.log(`✅ Job ${job.id} completed`);
        } catch (error) {
            const isRetryable = job.attempts + 1 < job.maxAttempts;
            const lastError = error instanceof Error ? error.message : String(error);

            console.error(`❌ Job ${job.id} failed:`, lastError);

            try {
                await prisma.backgroundJob.update({
                    where: { id: job.id },
                    data: {
                        status: isRetryable ? AuditStatus.PENDING : "FAILED",
                        attempts: { increment: 1 },
                        lastError,
                        // Exponential backoff for retries: 1min, 4min, 9min...
                        runAt: isRetryable
                            ? new Date(Date.now() + Math.pow(job.attempts + 1, 2) * 60 * 1000)
                            : job.runAt,
                    },
                });
            } catch (dbError) {
                console.error(`[JobWorker] Failed to update error status in DB for job ${job.id}:`, dbError);
            }

            void logsPubSub.publishLog({
                service: "job-worker",
                level: "error",
                message: `Job ${job.id} (${job.type}) failed: ${lastError}`,
                timestamp: Date.now(),
            });
        }
    }

    /**
     * Enqueue a new job
     */
    async enqueue(type: string, payload: any, options: { priority?: number; runAt?: Date; maxAttempts?: number } = {}): Promise<string> {
        const job = await prisma.backgroundJob.create({
            data: {
                type,
                payload,
                priority: options.priority || 0,
                runAt: options.runAt || new Date(),
                maxAttempts: options.maxAttempts || 3,
            },
        });

        // Trigger immediate processing
        void this.processJobs();

        return job.id;
    }
}

export const jobWorker = new JobWorker();
