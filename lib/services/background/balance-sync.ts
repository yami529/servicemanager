import { prisma } from "@/lib/db/prisma";
import { getActiveCoreService } from "@/lib/services/core-banking";
import { logsPubSub } from "@/lib/redis/logs-pubsub";
import { accountEvents, AccountEvent } from "@/lib/events/account-events";
import { jobWorker } from "./job-worker";
import { enqueueBalanceSync } from "./enqueue-balance-sync";

/**
 * Account Balance Sync Service
 *
 * Event-driven balance sync backed by the persistent BackgroundJob queue.
 * - TRANSACTION_COMPLETED → invalidates cache for both accounts, enqueues ACCOUNT_BALANCE_SYNC per account
 * - USER_LOGIN / ACCOUNT_DISCOVERED → enqueues BALANCE_SYNC (all accounts for user)
 * - Periodic fallback syncs all active MOBILE_BANKING users via BALANCE_SYNC jobs
 */

const EVENT_BASED_ENABLED = process.env.EVENT_BASED_ENABLED !== "false";
const SYNC_INTERVAL = EVENT_BASED_ENABLED
  ? parseInt(process.env.BALANCE_SYNC_FALLBACK_INTERVAL || "3600000") // 1 hour fallback
  : parseInt(process.env.BALANCE_SYNC_INTERVAL || "300000"); // 5 minutes (legacy)

export class AccountBalanceSyncService {
  private syncInterval: NodeJS.Timeout | null = null;

  start(): void {
    if (this.syncInterval) {
      console.log("⚠️ Balance sync service already running");
      return;
    }

    console.log("🚀 Starting account balance sync service...");
    console.log(`   Event-based: ${EVENT_BASED_ENABLED ? "ENABLED" : "DISABLED"}`);
    console.log(
      `   Sync interval: ${SYNC_INTERVAL / 1000 / 60} minutes${EVENT_BASED_ENABLED ? " (fallback only)" : ""}`
    );

    void logsPubSub.publishLog({
      service: "balance-sync",
      level: "info",
      message: `Service starting (interval=${SYNC_INTERVAL}ms, eventBased=${EVENT_BASED_ENABLED})`,
      timestamp: Date.now(),
    });

    if (EVENT_BASED_ENABLED) {
      this.registerEventListeners();
    }

    this.syncInterval = setInterval(() => {
      void this.syncPendingUsers();
    }, SYNC_INTERVAL);

    // Initial sync after 5 seconds
    setTimeout(() => {
      void this.syncPendingUsers();
    }, 5000);

    console.log("✅ Balance sync service started");
    void logsPubSub.publishLog({
      service: "balance-sync",
      level: "info",
      message: "Service started",
      timestamp: Date.now(),
    });
  }

  private registerEventListeners(): void {
    console.log("📡 Registering balance sync event listeners...");

    // User login — high-priority sync of all accounts
    accountEvents.on(AccountEvent.USER_LOGIN, ({ userId }) => {
      if (userId) {
        console.log(`🔔 Event: User login - queueing sync for user ${userId}`);
        void jobWorker.enqueue("BALANCE_SYNC", { userId }, { priority: 1 });
      }
    });

    // Account discovered — sync all accounts for the user
    accountEvents.on(AccountEvent.ACCOUNT_DISCOVERED, ({ userId }) => {
      if (userId) {
        console.log(`🔔 Event: Account discovered - queueing sync for user ${userId}`);
        void jobWorker.enqueue("BALANCE_SYNC", { userId });
      }
    });

    // Admin trigger
    accountEvents.on(AccountEvent.ADMIN_TRIGGER_SYNC, ({ userId }) => {
      if (userId) {
        console.log(`🔔 Event: Admin trigger - queueing sync for user ${userId}`);
        void jobWorker.enqueue("BALANCE_SYNC", { userId }, { priority: 2 });
      }
    });

    // Balance viewed (mini statement) — background sync
    accountEvents.on(AccountEvent.BALANCE_VIEWED, ({ userId }) => {
      if (userId) {
        console.log(`🔔 Event: Balance viewed - queueing sync for user ${userId}`);
        void jobWorker.enqueue("BALANCE_SYNC", { userId });
      }
    });

    console.log("✅ Event listeners registered");
  }

  stop(): void {
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
      this.syncInterval = null;
    }
    console.log("✅ Balance sync service stopped");
    void logsPubSub.publishLog({
      service: "balance-sync",
      level: "info",
      message: "Service stopped",
      timestamp: Date.now(),
    });
  }

  /**
   * Sync all accounts for a user.
   * Called by BALANCE_SYNC background jobs (login, account-discovery, periodic fallback).
   */
  async syncAllUserBalances(userId: number): Promise<{ synced: number; errors: number }> {
    const user = await prisma.mobileUser.findUnique({
      where: { id: userId },
      include: { accounts: true },
    });

    if (!user || user.accounts.length === 0) {
      return { synced: 0, errors: 0 };
    }

    const stats = { synced: 0, errors: 0 };

    // Invalidate cache then fetch fresh data from T24.
    // getAccountBalanceExtended will write the result back to MobileUserAccount automatically.
    await Promise.allSettled(
      user.accounts.map(async (account: any) => {
        try {
          const coreService = await getActiveCoreService();
          await coreService.invalidateBalance(account.accountNumber);
          const result = await coreService.getBalance(account.accountNumber);
          if (result.ok) {
            stats.synced++;
          } else {
            stats.errors++;
          }
        } catch (error) {
          console.error(`❌ Failed to sync balance for account ${account.accountNumber}:`, error);
          stats.errors++;
        }
      })
    );

    const { publishAccountsUpdate } = await import("@/lib/graphql/publish-accounts-update");
    await publishAccountsUpdate(userId);

    return stats;
  }

  /**
   * Sync a single account balance.
   * Called by ACCOUNT_BALANCE_SYNC background jobs (triggered by transactions).
   * Cache is already invalidated before this job runs.
   */
  async syncSingleAccountBalance(accountNumber: string, userId: number): Promise<boolean> {
    try {
      // Cache was already invalidated in the event handler, so this hits T24 and writes to DB.
      const result = await (await getActiveCoreService()).getBalance(accountNumber);
      if (!result.ok) {
        console.error(`❌ Failed to sync balance for account ${accountNumber}: ${result.error}`);
        void logsPubSub.publishLog({
          service: "balance-sync",
          level: "error",
          message: `T24 fetch failed for ${accountNumber}: ${result.error}`,
          timestamp: Date.now(),
        });
        return false;
      }

      const { publishAccountsUpdate } = await import("@/lib/graphql/publish-accounts-update");
      await publishAccountsUpdate(userId);

      console.log(`✅ Synced balance for account ${accountNumber} (user ${userId})`);
      void logsPubSub.publishLog({
        service: "balance-sync",
        level: "info",
        message: `Synced balance for account ${accountNumber} (user=${userId})`,
        timestamp: Date.now(),
        meta: { accountNumber },
      });
      return true;
    } catch (error) {
      console.error(`❌ Failed to sync account ${accountNumber}:`, error);
      void logsPubSub.publishLog({
        service: "balance-sync",
        level: "error",
        message: `Failed to sync account ${accountNumber}: ${error instanceof Error ? error.message : "Unknown error"}`,
        timestamp: Date.now(),
      });
      return false;
    }
  }

  private async syncPendingUsers(): Promise<void> {
    try {
      console.log("🔄 Starting periodic balance sync...");
      void logsPubSub.publishLog({
        service: "balance-sync",
        level: "info",
        message: "Periodic sync: scanning users",
        timestamp: Date.now(),
      });

      const users = await prisma.mobileUser.findMany({
        where: { isActive: true, context: "MOBILE_BANKING" },
        include: { accounts: true },
        take: 100,
      });

      console.log(`   Found ${users.length} mobile banking users to sync`);

      let accountCount = 0;
      for (const user of users) {
        if (user.accounts.length > 0) {
          void jobWorker.enqueue("BALANCE_SYNC", { userId: user.id });
          accountCount += user.accounts.length;
        }
      }

      console.log(`   Queued ${accountCount} accounts for sync`);
      console.log("✅ Periodic sync queued");
      void logsPubSub.publishLog({
        service: "balance-sync",
        level: "info",
        message: `Periodic sync queued (users=${users.length}, accounts=${accountCount})`,
        timestamp: Date.now(),
      });
    } catch (error) {
      console.error("❌ Error in periodic sync:", error);
      void logsPubSub.publishLog({
        service: "balance-sync",
        level: "error",
        message: `Periodic sync error: ${error instanceof Error ? error.message : "Unknown error"}`,
        timestamp: Date.now(),
      });
    }
  }

  getStatus(): { interval: number } {
    return { interval: SYNC_INTERVAL };
  }
}

export const balanceSyncService = new AccountBalanceSyncService();
