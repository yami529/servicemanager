export async function register() {
    if (process.env.NEXT_RUNTIME === 'nodejs') {
        // Patch console.* as early as possible so all logs are structured and persisted.
        const { patchConsole } = await import('@/lib/logging/console-patch');
        patchConsole();

        // Use dynamic imports to prevent Edge Runtime warnings
        const { initializeBuckets } = await import('@/lib/storage/minio');
        const { ensureApprovalIndexes, seedApprovalConfigs } = await import('@/lib/approval');

        // Initialize MinIO buckets on startup
        try {
            await initializeBuckets();
        } catch (error) {
            console.error('⚠️ MinIO initialization failed (will retry on first use):', error);
        }

        // Initialize approval system (required by web request handlers)
        try {
            await ensureApprovalIndexes();
            await seedApprovalConfigs();
            console.log('✅ Approval system initialized');
        } catch (error) {
            console.error('⚠️ Approval system initialization failed:', error);
        }

        // Pre-load the GraphQL schema so the first user request doesn't pay
        // the Node.js cold-module-loading cost (89 schema files, all resolvers/services).
        try {
            await import('@/lib/graphql/schema');
            console.log('✅ GraphQL schema pre-loaded');
        } catch (error) {
            console.error('⚠️ GraphQL schema pre-load failed:', error);
        }

        // Background jobs can be moved to a separate worker process
        // to avoid competing for DB connections and CPU with the web server.
        // Set ENABLE_BACKGROUND_JOBS=false on the web service and run
        //   npx tsx scripts/start-worker.ts
        // in a dedicated worker container.
        const enableBackgroundJobs = process.env.ENABLE_BACKGROUND_JOBS !== 'false';

        if (enableBackgroundJobs) {
            const { migrationScheduler } = await import('@/lib/services/scheduler');
            const { backupScheduler } = await import('@/lib/services/backup-scheduler');
            const { balanceSyncService } = await import('@/lib/services/background/balance-sync');
            const { accountDiscoveryService } = await import('@/lib/services/background/account-discovery');
            const { accountEnrichmentService } = await import('@/lib/services/background/account-enrichment');
            const { accountCleanupService } = await import('@/lib/services/background/account-cleanup');
            const { alertSettingsService } = await import('@/lib/services/background/alert-settings');
            const { alertListenerService } = await import('@/lib/services/background/alert-listeners');
            const { startTransactionProcessorJob } = await import('@/lib/jobs/transaction-processor-job');
            const { scheduledPaymentProcessor } = await import('@/lib/services/background/scheduled-payment-processor');
            const { approvedRegistrationProcessor } = await import('@/lib/services/background/approved-registration-processor');
            const { auditConsumer } = await import('@/lib/services/background/audit-consumer');
            const { logConsumer } = await import('@/lib/services/background/log-consumer');
            const { jobWorker } = await import('@/lib/services/background/job-worker');
            const { approvalExpiryJob } = await import('@/lib/services/background/approval-expiry');
            const { approvalRedisSyncJob } = await import('@/lib/services/background/approval-redis-sync');

            migrationScheduler.init();
            backupScheduler.init();
            balanceSyncService.start();
            accountDiscoveryService.start();
            accountEnrichmentService.start();
            accountCleanupService.start();
            alertSettingsService.start();
            alertListenerService.start();
            startTransactionProcessorJob();
            scheduledPaymentProcessor.start();
            approvedRegistrationProcessor.start();
            jobWorker.start();

            auditConsumer.start().catch(err => {
                console.error('⚠️ Audit consumer failed to start:', err);
            });

            logConsumer.start().catch(err => {
                console.error('⚠️ Log consumer failed to start:', err);
            });

            // Initialize approval system background jobs
            try {
                await approvalRedisSyncJob.runOnStartup();
                approvalExpiryJob.start();
            } catch (error) {
                console.error('⚠️ Approval background jobs failed to start:', error);
            }
        } else {
            console.log('ℹ️ Background jobs disabled (ENABLE_BACKGROUND_JOBS=false). Run scripts/start-worker.ts in a separate process.');
        }
    }
}
