#!/usr/bin/env node
/**
 * Standalone Worker Process
 *
 * Runs all background jobs (cron, intervals, polling) outside the Next.js
 * web server so they don't compete for DB connections or the event loop.
 *
 * Usage:
 *   npx tsx scripts/start-worker.ts
 */

let _qrGeneratorStop: (() => void) | null = null;

async function startWorker() {
  console.log("🚀 Starting background worker process...");

  // Ensure background jobs are enabled in this process
  process.env.ENABLE_BACKGROUND_JOBS = "true";

  // Import Prisma to ensure DB connection is ready
  const { prisma } = await import("@/lib/db/prisma");
  try {
    await prisma.$queryRaw`SELECT 1`;
    console.log("✅ Database connection ready");
  } catch (err) {
    console.error("❌ Database connection failed:", err);
    process.exit(1);
  }

  // Background services
  const { migrationScheduler } = await import("@/lib/services/scheduler");
  const { backupScheduler } = await import("@/lib/services/backup-scheduler");
  const { balanceSyncService } = await import("@/lib/services/background/balance-sync");
  const { accountDiscoveryService } = await import("@/lib/services/background/account-discovery");
  const { accountEnrichmentService } = await import("@/lib/services/background/account-enrichment");
  const { accountCleanupService } = await import("@/lib/services/background/account-cleanup");
  const { alertSettingsService } = await import("@/lib/services/background/alert-settings");
  const { alertListenerService } = await import("@/lib/services/background/alert-listeners");
  const { exchangeRateSyncService } = await import("@/lib/services/background/exchange-rate-sync");
  const { startTransactionProcessorJob } = await import("@/lib/jobs/transaction-processor-job");
  const { scheduledPaymentProcessor } = await import("@/lib/services/background/scheduled-payment-processor");
  const { approvedRegistrationProcessor } = await import("@/lib/services/background/approved-registration-processor");
  const { auditConsumer } = await import("@/lib/services/background/audit-consumer");
  const { logConsumer } = await import("@/lib/services/background/log-consumer");
  const { jobWorker } = await import("@/lib/services/background/job-worker");
  const { qrGeneratorWorker } = await import("@/lib/workers/qr-generator");
  const { approvalExpiryJob } = await import("@/lib/services/background/approval-expiry");
  const { approvalRedisSyncJob } = await import("@/lib/services/background/approval-redis-sync");
  const { ensureApprovalIndexes, seedApprovalConfigs } = await import("@/lib/approval");

  // Initialize approval system (shared with web server, idempotent)
  try {
    await ensureApprovalIndexes();
    await seedApprovalConfigs();
    await approvalRedisSyncJob.runOnStartup();
    approvalExpiryJob.start();
    console.log("✅ Approval system initialized");
  } catch (error) {
    console.error("⚠️ Approval system initialization failed:", error);
  }

  // Start all background services
  migrationScheduler.init();
  backupScheduler.init();
  balanceSyncService.start();
  accountDiscoveryService.start();
  accountEnrichmentService.start();
  accountCleanupService.start();
  alertSettingsService.start();
  alertListenerService.start();
  exchangeRateSyncService.start();
  startTransactionProcessorJob();
  scheduledPaymentProcessor.start();
  approvedRegistrationProcessor.start();
  jobWorker.start();
  qrGeneratorWorker.start();
  _qrGeneratorStop = () => qrGeneratorWorker.stop();

  auditConsumer.start().catch((err: any) => {
    console.error("⚠️ Audit consumer failed to start:", err);
  });

  logConsumer.start().catch((err: any) => {
    console.error("⚠️ Log consumer failed to start:", err);
  });

  console.log("✅ All background services started");

  // Keep process alive
  setInterval(() => {
    // heartbeat — prevents Node.js from exiting when no pending timers
  }, 60_000);
}

// Graceful shutdown
function shutdown(signal: string) {
  console.log(`\n${signal} received. Shutting down worker...`);
  _qrGeneratorStop?.();
  process.exit(0);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

startWorker().catch((err) => {
  console.error("❌ Worker failed to start:", err);
  process.exit(1);
});
