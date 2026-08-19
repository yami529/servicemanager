/**
 * Approval Redis Sync Job
 *
 * Rebuilds Redis locks and counters from MongoDB on startup.
 * Also runs periodically as a health check.
 *
 * Ensures Redis stays in sync with MongoDB even after Redis restarts.
 */

import cron, { type ScheduledTask } from "node-cron";
import { findPendingApprovalRequests } from "@/lib/approval/mongo-store";
import {
  rebuildLocksFromPendingRequests,
  buildPendingKey,
  buildAwaitingKey,
} from "@/lib/approval/redis-lock";
import { redis } from "@/lib/db/redis";

class ApprovalRedisSyncJob {
  private cronJob: ScheduledTask | null = null;
  private isProcessing = false;

  /**
   * Run once at application startup.
   */
  async runOnStartup(): Promise<void> {
    console.log("🔄 Running approval Redis sync on startup...");
    await this.sync();
  }

  /**
   * Start periodic health check (every 5 minutes).
   */
  start(): void {
    if (this.cronJob) {
      console.log("⚠️ Approval Redis sync job already running");
      return;
    }

    console.log("🚀 Starting approval Redis sync job...");

    // Run every 5 minutes
    this.cronJob = cron.schedule("*/5 * * * *", async () => {
      if (this.isProcessing) return;
      this.isProcessing = true;

      try {
        await this.sync();
      } catch (error) {
        console.error("❌ Approval Redis sync error:", error);
      } finally {
        this.isProcessing = false;
      }
    });

    console.log("✅ Approval Redis sync job started (every 5 minutes)");
  }

  stop(): void {
    if (this.cronJob) {
      this.cronJob.stop();
      this.cronJob = null;
      console.log("✅ Approval Redis sync job stopped");
    }
  }

  private async sync(): Promise<void> {
    const pendingRequests = await findPendingApprovalRequests();

    if (pendingRequests.length === 0) {
      // Clear all approval locks if nothing is pending
      // (This handles the case where Redis has stale locks)
      // We don't clear here to avoid race conditions — just log
      console.log("ℹ️ No pending approval requests found");
      return;
    }

    // Rebuild entity locks
    const requestsWithEntities = pendingRequests.filter(
      (r) => r.targetEntityType && r.targetEntityId
    );

    await rebuildLocksFromPendingRequests(
      requestsWithEntities.map((r) => ({
        _id: r._id.toString(),
        type: r.type,
        currentLevel: r.currentLevel,
        requiredLevels: r.requiredLevels,
        requestedBy: r.requestedBy,
        targetEntityType: r.targetEntityType,
        targetEntityId: r.targetEntityId,
        payloadHash: r.payloadHash,
        requestedAt: r.requestedAt,
        expiresAt: r.expiresAt,
      }))
    );

    // Rebuild badge counters
    const pendingByUser = new Map<string, number>();
    for (const req of pendingRequests) {
      const count = pendingByUser.get(req.requestedById) ?? 0;
      pendingByUser.set(req.requestedById, count + 1);
    }

    // Batch update counters
    const pipeline = redis.pipeline();
    for (const [userId, count] of pendingByUser.entries()) {
      pipeline.set(buildPendingKey(userId), count.toString());
    }

    try {
      await pipeline.exec();
    } catch (error) {
      console.error("❌ Failed to update approval counters:", error);
    }

    console.log(
      `✅ Approval Redis sync complete: ${pendingRequests.length} pending requests, ${requestsWithEntities.length} locks rebuilt`
    );
  }
}

export const approvalRedisSyncJob = new ApprovalRedisSyncJob();
