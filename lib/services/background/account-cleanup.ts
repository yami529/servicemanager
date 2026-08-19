import { prisma } from "@/lib/db/prisma";
import { servicePubSub, ServiceChannel } from "@/lib/redis/pubsub";
import { logsPubSub } from "@/lib/redis/logs-pubsub";

/**
 * Account Cleanup Service
 * 
 * Background service that cleans up orphan and duplicate accounts using high-performance DB procedures.
 * 
 * Features:
 * - Runs every 7 days (configurable)
 * - Removes duplicate accounts at the database level for maximum speed
 * - Logs all cleanup operations
 */

// Configuration
const CLEANUP_INTERVAL = parseInt(process.env.ACCOUNT_CLEANUP_INTERVAL || "604800000"); // 7 days
const CLEANUP_BATCH_SIZE = parseInt(process.env.ACCOUNT_CLEANUP_BATCH_SIZE || "1000"); // Increased for SP

export class AccountCleanupService {
    private cleanupInterval: NodeJS.Timeout | null = null;
    private isRunning = false;

    /**
     * Start the account cleanup service
     */
    start(): void {
        if (this.cleanupInterval) {
            console.log("⚠️ Account cleanup service already running");
            void logsPubSub.publishLog({
                service: "account-cleanup",
                level: "warn",
                message: "Start called but service already running",
                timestamp: Date.now(),
            });
            return;
        }

        console.log("🚀 Starting account cleanup service (DB Procedure version)...");
        console.log(`   Cleanup interval: ${CLEANUP_INTERVAL / 1000 / 60 / 60 / 24} days`);

        void logsPubSub.publishLog({
            service: "account-cleanup",
            level: "info",
            message: `Service starting (interval=${CLEANUP_INTERVAL}ms, DB Procedure enabled)`,
            timestamp: Date.now(),
        });

        // Start periodic cleanup
        this.cleanupInterval = setInterval(() => {
            this.cleanupOrphanAccounts();
        }, CLEANUP_INTERVAL);

        // Initial cleanup after 5 minutes
        setTimeout(() => {
            this.cleanupOrphanAccounts();
        }, 300000);
    }

    /**
     * Stop the account cleanup service
     */
    stop(): void {
        if (this.cleanupInterval) {
            clearInterval(this.cleanupInterval);
            this.cleanupInterval = null;
        }
        console.log("✅ Account cleanup service stopped");
    }

    /**
     * Clean up orphan and duplicate accounts using Prisma queries.
     * Finds accounts with the same accountNumber + mobileUserId and removes duplicates,
     * keeping the oldest record (lowest id).
     */
    private async cleanupOrphanAccounts(): Promise<void> {
        if (this.isRunning) return;

        this.isRunning = true;

        try {
            console.log("🧹 Starting account cleanup...");
            void logsPubSub.publishLog({
                service: "account-cleanup",
                level: "info",
                message: "Deduplication run started",
                timestamp: Date.now(),
            });

            // Find duplicate accounts (same accountNumber + mobileUserId)
            const duplicates = await prisma.$queryRaw<
                { accountNumber: string; mobileUserId: number; cnt: bigint; minId: number }[]
            >`
                SELECT "account_number" as "accountNumber", "mobile_user_id" as "mobileUserId", COUNT(*) as cnt, MIN(id) as "minId"
                FROM "fdh_mobile_user_accounts"
                WHERE "account_number" IS NOT NULL
                GROUP BY "account_number", "mobile_user_id"
                HAVING COUNT(*) > 1
                LIMIT ${CLEANUP_BATCH_SIZE}
            `;

            let removedCount = 0;

            for (const dup of duplicates) {
                // Delete all duplicates except the one with the lowest id
                const result = await prisma.mobileUserAccount.deleteMany({
                    where: {
                        accountNumber: dup.accountNumber,
                        mobileUserId: dup.mobileUserId,
                        id: { not: dup.minId },
                    },
                });
                removedCount += result.count;
            }

            console.log(`✅ Account cleanup complete: removed ${removedCount} duplicate(s) from ${duplicates.length} group(s)`);
            void logsPubSub.publishLog({
                service: "account-cleanup",
                level: "info",
                message: `Cleanup completed: removed ${removedCount} duplicate(s) from ${duplicates.length} group(s)`,
                timestamp: Date.now(),
            });
        } catch (error) {
            console.error("❌ Account cleanup failed:", error);
            void logsPubSub.publishLog({
                service: "account-cleanup",
                level: "error",
                message: `Cleanup run failed: ${error instanceof Error ? error.message : "Unknown error"}`,
                timestamp: Date.now(),
            });
        } finally {
            this.isRunning = false;
            await this.updateStatus();
        }
    }

    /**
     * Manually trigger cleanup
     */
    async cleanupNow(): Promise<void> {
        await this.cleanupOrphanAccounts();
    }

    /**
     * Update status in Redis
     */
    private async updateStatus(): Promise<void> {
        await servicePubSub.publishStatus(ServiceChannel.ACCOUNT_CLEANUP, {
            service: "account-cleanup",
            timestamp: Date.now(),
            status: this.getStatus(),
        });
    }

    /**
     * Get service status
     */
    getStatus(): {
        running: boolean;
        cleaning: boolean;
        interval: number;
    } {
        return {
            running: this.cleanupInterval !== null,
            cleaning: this.isRunning,
            interval: CLEANUP_INTERVAL,
        };
    }
}

// Singleton instance
export const accountCleanupService = new AccountCleanupService();
