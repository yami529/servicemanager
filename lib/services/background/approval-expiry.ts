/**
 * Approval Expiry Background Job
 *
 * Periodically checks MongoDB for expired approval requests
 * and marks them as EXPIRED. Also cleans up Redis locks.
 *
 * Runs every 1 minute.
 */

import cron, { type ScheduledTask } from "node-cron";
import { expireRequests } from "@/lib/approval/service";

class ApprovalExpiryJob {
  private cronJob: ScheduledTask | null = null;
  private isProcessing = false;

  start(): void {
    if (this.cronJob) {
      console.log("⚠️ Approval expiry job already running");
      return;
    }

    console.log("🚀 Starting approval expiry job...");

    // Run every 1 minute
    this.cronJob = cron.schedule("*/1 * * * *", async () => {
      if (this.isProcessing) return;
      this.isProcessing = true;

      try {
        const count = await expireRequests();
        if (count > 0) {
          console.log(`⏰ Expired ${count} approval request(s)`);
        }
      } catch (error) {
        console.error("❌ Approval expiry job error:", error);
      } finally {
        this.isProcessing = false;
      }
    });

    console.log("✅ Approval expiry job started (every 1 minute)");
  }

  stop(): void {
    if (this.cronJob) {
      this.cronJob.stop();
      this.cronJob = null;
      console.log("✅ Approval expiry job stopped");
    }
  }

  async runOnce(): Promise<number> {
    return expireRequests();
  }
}

export const approvalExpiryJob = new ApprovalExpiryJob();
