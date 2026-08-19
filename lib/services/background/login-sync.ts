import { accountDiscoveryService } from "./account-discovery";
import { accountEnrichmentService } from "./account-enrichment";
import { balanceSyncService } from "./balance-sync";
import { prisma } from "@/lib/db/prisma";
import { logsPubSub } from "@/lib/redis/logs-pubsub";

/**
 * Login Sync Service
 * 
 * Orchestrates instant account discovery, enrichment, and balance synchronization
 * when a user logs in to provide an "instant" feel.
 */

const LOGIN_SYNC_TIMEOUT_MS = parseInt(process.env.LOGIN_SYNC_TIMEOUT_MS || "5000"); // 5 seconds default

export async function syncUserAccountsOnLogin(userId: number): Promise<{
    discovery: { added: number };
    enrichment: { enriched: number; errors: number };
    balances: { synced: number; errors: number };
    duration: number;
}> {
    const startTime = Date.now();

    console.log(`⚡ Instant login sync started for user ${userId}`);
    void logsPubSub.publishLog({
        service: "login-sync",
        level: "info",
        message: `Instant sync started for user ${userId}`,
        timestamp: startTime,
    });

    try {
        // 1. Discover accounts (First page only for speed)
        // Wrap in timeout to ensure we don't block login for too long
        const discoveryPromise = accountDiscoveryService.discoverForUserSync(userId);

        const timeoutPromise = new Promise((_, reject) =>
            setTimeout(() => reject(new Error("Login sync timed out")), LOGIN_SYNC_TIMEOUT_MS)
        );

        const discoveryResult = await Promise.race([discoveryPromise, timeoutPromise]) as any;

        // 2. Enrich accounts missing category info
        // We enrich both newly discovered accounts AND existing ones missing category data
        const accountsToEnrich = await prisma.mobileUserAccount.findMany({
            where: {
                mobileUserId: userId,
                OR: [
                    { categoryId: null },
                    { categoryName: null },
                    { accountType: "UNKNOWN" },
                ],
            },
            select: { accountNumber: true },
        });

        const accountNumbersToEnrich = accountsToEnrich.map((a: any) => a.accountNumber);

        let enrichmentResult = { enriched: 0, errors: 0 };
        if (accountNumbersToEnrich.length > 0) {
            console.log(`   User ${userId}: Found ${accountNumbersToEnrich.length} accounts needing enrichment`);
            enrichmentResult = await accountEnrichmentService.enrichAccountsSync(accountNumbersToEnrich);
        }

        // 3. Sync balances for ALL accounts (to ensure fresh data)
        const balanceResult = await balanceSyncService.syncAllUserBalances(userId);

        const duration = Date.now() - startTime;

        console.log(`✅ Instant login sync complete for user ${userId}:`, {
            discovery: discoveryResult.added,
            enrichment: enrichmentResult.enriched,
            balances: balanceResult.synced,
            duration: `${duration}ms`
        });

        void logsPubSub.publishLog({
            service: "login-sync",
            level: "info",
            message: `Instant sync complete (discovery=${discoveryResult.added}, enrichment=${enrichmentResult.enriched}, balances=${balanceResult.synced}, duration=${duration}ms)`,
            timestamp: Date.now(),
        });

        return {
            discovery: { added: discoveryResult.added },
            enrichment: enrichmentResult,
            balances: balanceResult,
            duration
        };
    } catch (error) {
        const duration = Date.now() - startTime;
        console.error(`❌ Instant login sync failed for user ${userId} after ${duration}ms:`, error);

        void logsPubSub.publishLog({
            service: "login-sync",
            level: "error",
            message: `Instant sync failed for user ${userId}: ${error instanceof Error ? error.message : "Unknown error"}`,
            timestamp: Date.now(),
        });

        throw error;
    }
}
