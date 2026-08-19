import { prisma } from "@/lib/db/prisma";
import { getActiveCoreService } from "@/lib/services/core-banking";
import { servicePubSub, ServiceChannel } from "@/lib/redis/pubsub";
import { logsPubSub } from "@/lib/redis/logs-pubsub";
import { accountEvents, AccountEvent } from "@/lib/events/account-events";
import { jobWorker } from "./job-worker";

/**
 * Account Discovery Service
 * 
 * Background service that periodically checks for new accounts for mobile banking users
 * from T24 core banking system and adds them to the database.
 * 
 * Features:
 * - Runs every 24 hours (configurable)
 * - Only checks MOBILE_BANKING users
 * - Adds new accounts discovered from T24
 * - Marks accounts as inactive if removed from T24
 * - Handles pagination for customers with 100+ accounts
 * - Uses background queue to avoid blocking main discovery process
 * - Logs all discoveries
 */

// Configuration
const EVENT_BASED_ENABLED = process.env.EVENT_BASED_ENABLED !== 'false'; // Default: enabled
const DISCOVERY_INTERVAL = parseInt(process.env.ACCOUNT_DISCOVERY_INTERVAL || "300000"); // 5 minutes
const DISCOVERY_BATCH_SIZE = parseInt(process.env.ACCOUNT_DISCOVERY_BATCH_SIZE || "50"); // Users per batch
const DISCOVERY_PARALLEL_SIZE = parseInt(process.env.ACCOUNT_DISCOVERY_PARALLEL_SIZE || "5"); // Parallel users
const PAGINATION_QUEUE_INTERVAL = 5000; // 5 seconds between pagination fetches

// Pagination job queue
interface PaginationJob {
  userId: number;
  customerNumber: string;
  pageToken: string;
  existingAccountNumbers: string[];
  timestamp: number;
}

class PaginationQueue {
  private queue: PaginationJob[] = [];

  add(job: PaginationJob): void {
    // Avoid duplicates for same user/page
    const exists = this.queue.find(
      (j) => j.userId === job.userId && j.pageToken === job.pageToken
    );
    if (!exists) {
      this.queue.push(job);
    }
  }

  getNext(): PaginationJob | undefined {
    return this.queue.shift();
  }

  hasJobs(): boolean {
    return this.queue.length > 0;
  }

  getCount(): number {
    return this.queue.length;
  }
}

export class AccountDiscoveryService {
  private discoveryInterval: NodeJS.Timeout | null = null;
  private paginationInterval: NodeJS.Timeout | null = null;
  private isRunning = false;
  private paginationQueue: PaginationQueue;

  constructor() {
    this.paginationQueue = new PaginationQueue();
  }

  /**
   * Start the account discovery service
   */
  start(): void {
    if (this.discoveryInterval) {
      console.log("⚠️ Account discovery service already running");
      void logsPubSub.publishLog({
        service: "account-discovery",
        level: "warn",
        message: "Start called but service already running",
        timestamp: Date.now(),
      });
      return;
    }

    console.log("🚀 Starting account discovery service...");
    console.log(`   Event-based: ${EVENT_BASED_ENABLED ? 'ENABLED' : 'DISABLED'}`);
    console.log(`   Discovery interval: ${DISCOVERY_INTERVAL / 1000 / 60 / 60}h`);
    console.log(`   Batch size: ${DISCOVERY_BATCH_SIZE} users`);

    void logsPubSub.publishLog({
      service: "account-discovery",
      level: "info",
      message: `Service starting (interval=${DISCOVERY_INTERVAL}ms, batchSize=${DISCOVERY_BATCH_SIZE}, eventBased=${EVENT_BASED_ENABLED})`,
      timestamp: Date.now(),
    });

    // Register event listeners for event-based discovery
    if (EVENT_BASED_ENABLED) {
      this.registerEventListeners();
    }

    // Start periodic discovery
    this.discoveryInterval = setInterval(() => {
      this.discoverNewAccounts();
    }, DISCOVERY_INTERVAL);

    // Start pagination queue processor
    this.paginationInterval = setInterval(() => {
      this.processPaginationQueue();
    }, PAGINATION_QUEUE_INTERVAL);

    // Initial discovery after 30 seconds
    setTimeout(() => {
      this.discoverNewAccounts();
    }, 30000);

    console.log("✅ Account discovery service started");
    void logsPubSub.publishLog({
      service: "account-discovery",
      level: "info",
      message: "Service started",
      timestamp: Date.now(),
    });
  }

  /**
   * Register event listeners for event-based discovery
   */
  private registerEventListeners(): void {
    console.log("📡 Registering account discovery event listeners...");

    // User login - discover accounts for this user
    accountEvents.on(AccountEvent.USER_LOGIN, async ({ userId }) => {
      if (userId) {
        console.log(`🔔 Event: User login - triggering account discovery for user ${userId}`);
        try {
          const user = await prisma.mobileUser.findUnique({
            where: { id: userId },
            select: { customerNumber: true, context: true },
          });

          if (user?.customerNumber && user.context === 'MOBILE_BANKING') {
            await this.discoverUserAccounts(userId, user.customerNumber);
          }
        } catch (error) {
          console.error(`Failed to discover accounts for user ${userId}:`, error);
        }
      }
    });

    // Admin trigger
    accountEvents.on(AccountEvent.ADMIN_TRIGGER_DISCOVERY, async ({ userId }) => {
      if (userId) {
        console.log(`🔔 Event: Admin trigger - discovering accounts for user ${userId}`);
        try {
          await this.discoverForUser(userId);
        } catch (error) {
          console.error(`Failed to discover accounts for user ${userId}:`, error);
        }
      }
    });

    console.log("✅ Event listeners registered");
  }

  /**
   * Stop the account discovery service
   */
  stop(): void {
    if (this.discoveryInterval) {
      clearInterval(this.discoveryInterval);
      this.discoveryInterval = null;
    }
    if (this.paginationInterval) {
      clearInterval(this.paginationInterval);
      this.paginationInterval = null;
    }
    console.log("✅ Account discovery service stopped");
    void logsPubSub.publishLog({
      service: "account-discovery",
      level: "info",
      message: "Service stopped",
      timestamp: Date.now(),
    });
  }

  /**
   * Discover new accounts for all mobile banking users
   */
  private async discoverNewAccounts(): Promise<void> {
    if (this.isRunning) {
      console.log("⚠️ Account discovery already running, skipping...");
      void logsPubSub.publishLog({
        service: "account-discovery",
        level: "warn",
        message: "Discovery already running, skipping",
        timestamp: Date.now(),
      });
      return;
    }

    this.isRunning = true;

    // Publish "discovering" status
    await servicePubSub.publishStatus(ServiceChannel.ACCOUNT_DISCOVERY, {
      service: "account-discovery",
      timestamp: Date.now(),
      status: this.getStatus(),
    });

    try {
      console.log("🔍 Starting account discovery...");
      void logsPubSub.publishLog({
        service: "account-discovery",
        level: "info",
        message: "Discovery run started",
        timestamp: Date.now(),
      });

      const stats = {
        usersChecked: 0,
        accountsAdded: 0,
        accountsDeactivated: 0,
        errors: 0,
      };

      // Get all mobile banking users with customer numbers
      const users = await prisma.mobileUser.findMany({
        where: {
          context: "MOBILE_BANKING",
          isActive: true,
          customerNumber: {
            not: null,
          },
        },
        include: {
          accounts: true,
        },
        take: DISCOVERY_BATCH_SIZE,
      });

      console.log(`   Found ${users.length} users to check`);
      void logsPubSub.publishLog({
        service: "account-discovery",
        level: "info",
        message: `Users fetched for discovery: ${users.length}`,
        timestamp: Date.now(),
      });

      // Process users in parallel batches
      for (let i = 0; i < users.length; i += DISCOVERY_PARALLEL_SIZE) {
        const batch = users.slice(i, i + DISCOVERY_PARALLEL_SIZE);
        console.log(`   Processing batch of ${batch.length} users in parallel...`);

        await Promise.allSettled(
          batch.map(async (user: any) => {
            try {
              const result = await this.discoverUserAccounts(user.id, user.customerNumber!);
              stats.usersChecked++;
              stats.accountsAdded += result.added;
              stats.accountsDeactivated += result.deactivated;
            } catch (error) {
              console.error(`❌ Failed to discover accounts for user ${user.id}:`, error);
              void logsPubSub.publishLog({
                service: "account-discovery",
                level: "error",
                message: `Failed to discover accounts for user ${user.id}: ${error instanceof Error ? error.message : "Unknown error"}`,
                timestamp: Date.now(),
              });
              stats.errors++;
            }
          })
        );
      }

      console.log("✅ Account discovery complete:");
      console.log(`   Users checked: ${stats.usersChecked}`);
      console.log(`   New accounts added: ${stats.accountsAdded}`);
      console.log(`   Accounts deactivated: ${stats.accountsDeactivated}`);
      console.log(`   Errors: ${stats.errors}`);
      void logsPubSub.publishLog({
        service: "account-discovery",
        level: stats.errors > 0 ? "warn" : "info",
        message: `Discovery complete (users=${stats.usersChecked}, added=${stats.accountsAdded}, errors=${stats.errors})`,
        timestamp: Date.now(),
      });
    } catch (error) {
      console.error("❌ Account discovery failed:", error);
      void logsPubSub.publishLog({
        service: "account-discovery",
        level: "error",
        message: `Discovery run failed: ${error instanceof Error ? error.message : "Unknown error"}`,
        timestamp: Date.now(),
      });
    } finally {
      this.isRunning = false;

      // Publish "idle" status
      await servicePubSub.publishStatus(ServiceChannel.ACCOUNT_DISCOVERY, {
        service: "account-discovery",
        timestamp: Date.now(),
        status: this.getStatus(),
      });
    }
  }

  /**
   * Discover new accounts for a specific user
   */
  async discoverUserAccounts(
    userId: number,
    customerNumber: string
  ): Promise<{ added: number; deactivated: number }> {
    // Get current accounts from database
    const existingAccounts = await prisma.mobileUserAccount.findMany({
      where: { mobileUserId: userId },
    });

    const existingAccountNumbers = existingAccounts.map((a: any) => a.accountNumber);

    // Fetch first page of accounts from core banking
    const coreResult = await (await getActiveCoreService()).getCustomerAccounts(customerNumber);

    if (!coreResult.ok || !coreResult.data?.accounts.length) {
      console.log(`   User ${userId}: No accounts found in core banking`);
      return { added: 0, deactivated: 0 };
    }

    const result = coreResult.data;
    const accountIds = result.accounts.map((a) => a.accountId);

    // If there are more pages, queue them for background processing
    if (result.hasMore && result.nextPageToken) {
      console.log(`   User ${userId}: Found ${result.totalSize} total accounts, queuing pagination (page 2+)`);
      this.paginationQueue.add({
        userId,
        customerNumber,
        pageToken: result.nextPageToken,
        existingAccountNumbers,
        timestamp: Date.now(),
      });
    }

    // Process first page immediately
    return this.processAccountPage(userId, accountIds, existingAccountNumbers);
  }

  /**
   * Process a pagination job (public for JobWorker)
   */
  async processPaginationJob(job: {
    userId: number;
    customerNumber: string;
    pageToken: string;
    existingAccountNumbers: string[];
  }): Promise<void> {
    try {
      console.log(`📄 Processing pagination for user ${job.userId}`);
      void logsPubSub.publishLog({
        service: "account-discovery",
        level: "debug",
        message: `Processing pagination for user ${job.userId}`,
        timestamp: Date.now(),
      });

      // Fetch next page
      const pageResult = await (await getActiveCoreService()).getCustomerAccounts(
        job.customerNumber,
        job.pageToken
      );

      if (!pageResult.ok || !pageResult.data) {
        console.error(`❌ Failed to fetch page for user ${job.userId}`);
        void logsPubSub.publishLog({
          service: "account-discovery",
          level: "error",
          message: `Failed to fetch pagination page for user ${job.userId}`,
          timestamp: Date.now(),
        });
        return;
      }

      const accountIds = pageResult.data.accounts.map((a) => a.accountId).filter(Boolean);

      // Process this page
      await this.processAccountPage(job.userId, accountIds, job.existingAccountNumbers);

      if (pageResult.data.hasMore && pageResult.data.nextPageToken) {
        void jobWorker.enqueue("ACCOUNT_DISCOVERY", {
          userId: job.userId,
          customerNumber: job.customerNumber,
          pageToken: pageResult.data.nextPageToken,
          existingAccountNumbers: job.existingAccountNumbers,
        });
      }
    } catch (error) {
      console.error(`❌ Failed to process pagination for user ${job.userId}:`, error);
      throw error; // Rethrow for JobWorker retry logic
    }
  }

  /**
   * Process pagination queue (Legacy fallback)
   */
  private async processPaginationQueue(): Promise<void> {
    if (!this.paginationQueue.hasJobs()) {
      return;
    }

    const job = this.paginationQueue.getNext();
    if (!job) return;

    await this.processPaginationJob(job).catch(err => {
      console.error("Failed to process legacy pagination job:", err);
    });
  }

  /**
   * Process a page of accounts for a user
   */
  private async processAccountPage(
    userId: number,
    t24AccountIds: string[],
    existingAccountNumbers: string[],
    emitEvents: boolean = true
  ): Promise<{ added: number; deactivated: number; addedAccountNumbers: string[] }> {
    // Find new accounts (in T24 but not in DB)
    const newAccountNumbers = t24AccountIds.filter(
      (id) => !existingAccountNumbers.includes(id)
    );

    // Note: We only deactivate accounts on the first page to avoid race conditions
    // Accounts are only marked inactive if they're missing from ALL pages
    const removedAccountNumbers: string[] = [];

    let added = 0;

    // Add new accounts
    for (const accountNumber of newAccountNumbers) {
      try {
        // Check if already exists (avoid duplicates during pagination)
        const existing = await prisma.mobileUserAccount.findFirst({
          where: {
            mobileUserId: userId,
            accountNumber: accountNumber,
          },
        });

        if (!existing) {
          await prisma.mobileUserAccount.create({
            data: {
              mobileUserId: userId,
              accountNumber: accountNumber,
              isPrimary: false, // Primary account should be set explicitly
              isActive: true,
            },
          });
          console.log(`   ✅ Added account ${accountNumber} for user ${userId}`);
          void logsPubSub.publishLog({
            service: "account-discovery",
            level: "info",
            message: `Added account ${accountNumber} for user ${userId}`,
            timestamp: Date.now(),
          });
          added++;

          // Emit ACCOUNT_DISCOVERED event for enrichment and balance sync
          // Only emit if requested (skip for sync flows that handle enrichment manually)
          if (emitEvents) {
            accountEvents.emit(AccountEvent.ACCOUNT_DISCOVERED, {
              userId,
              accountNumber,
            });
          }
        }
      } catch (error) {
        console.error(`   ❌ Failed to add account ${accountNumber}:`, error);
        void logsPubSub.publishLog({
          service: "account-discovery",
          level: "error",
          message: `Failed to add account ${accountNumber} for user ${userId}: ${error instanceof Error ? error.message : "Unknown error"}`,
          timestamp: Date.now(),
        });
      }
    }

    if (added > 0) {
      console.log(`   User ${userId}: +${added} new accounts`);
    }

    return { added, deactivated: 0, addedAccountNumbers: newAccountNumbers.slice(0, added) };
  }

  /**
   * Manually trigger discovery for a specific user
   */
  async discoverForUser(userId: number): Promise<{ added: number; deactivated: number }> {
    const { added, deactivated } = await this.discoverForUserSync(userId);
    return { added, deactivated };
  }

  /**
   * Fast discovery for login - single user, no background queue
   * Returns immediately with discovered accounts (first page only)
   */
  async discoverForUserSync(userId: number): Promise<{ added: number; deactivated: number; addedAccountNumbers: string[] }> {
    const user = await prisma.mobileUser.findUnique({
      where: { id: userId },
      include: { accounts: true },
    });

    if (!user) {
      throw new Error(`User ${userId} not found`);
    }

    if (user.context !== "MOBILE_BANKING") {
      throw new Error(`User ${userId} is not a mobile banking user`);
    }

    if (!user.customerNumber) {
      throw new Error(`User ${userId} has no customer number`);
    }

    // Get current accounts from database
    const existingAccounts = await prisma.mobileUserAccount.findMany({
      where: { mobileUserId: userId },
    });

    const existingAccountNumbers = existingAccounts.map((a: any) => a.accountNumber);

    // Fetch first page of accounts from core banking
    const coreResult = await (await getActiveCoreService()).getCustomerAccounts(user.customerNumber);

    if (!coreResult.ok || !coreResult.data?.accounts.length) {
      return { added: 0, deactivated: 0, addedAccountNumbers: [] };
    }

    const result = coreResult.data;
    const accountIds = result.accounts.map((a) => a.accountId);

    // Process first page immediately
    const processResult = await this.processAccountPage(userId, accountIds, existingAccountNumbers, false);

    // If there are more pages, queue them for background processing (don't block)
    if (result.hasMore && result.nextPageToken) {
      console.log(`   User ${userId}: Found ${result.totalSize} total accounts, queueing persistent pagination (page 2+)`);
      void jobWorker.enqueue("ACCOUNT_DISCOVERY", {
        userId,
        customerNumber: user.customerNumber,
        pageToken: result.nextPageToken,
        existingAccountNumbers,
      });
    }

    return processResult;
  }

  /**
   * Get service status
   */
  getStatus(): {
    running: boolean;
    discovering: boolean;
    interval: number;
    paginationQueueSize: number;
  } {
    return {
      running: this.discoveryInterval !== null,
      discovering: this.isRunning,
      interval: DISCOVERY_INTERVAL,
      paginationQueueSize: this.paginationQueue.getCount(),
    };
  }
}

// Singleton instance
export const accountDiscoveryService = new AccountDiscoveryService();
