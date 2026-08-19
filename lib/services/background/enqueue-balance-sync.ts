import { prisma } from "@/lib/db/prisma";
import { getActiveCoreService } from "@/lib/services/core-banking";

/**
 * Enqueue a balance sync job for a specific account.
 *
 * Invalidates the Redis balance cache and creates a BackgroundJob record
 * so the Job Worker fetches a fresh balance from T24 and updates the DB.
 *
 * This is called directly from transaction services rather than relying on
 * the EventEmitter, which does not propagate across Next.js module contexts
 * (instrumentation.ts vs API routes).
 */
export async function enqueueBalanceSync(
    accountNumber: string,
    userId: number,
    source?: string
): Promise<void> {
    await (await getActiveCoreService()).invalidateBalance(accountNumber);
    await prisma.backgroundJob.create({
        data: {
            type: "ACCOUNT_BALANCE_SYNC",
            payload: { accountNumber, userId },
            priority: 1,
            runAt: new Date(),
            maxAttempts: 3,
        },
    });
    console.log(
        `✅ [BalanceSync] Queued ACCOUNT_BALANCE_SYNC for ${accountNumber}` +
        (source ? ` (${source})` : "")
    );
}

/**
 * Enqueue balance sync for an account number that may belong to another user.
 * Looks up the owner from the database first.
 */
export async function enqueueBalanceSyncByAccount(
    accountNumber: string,
    source?: string
): Promise<void> {
    const account = await prisma.mobileUserAccount.findFirst({
        where: { accountNumber },
        select: { mobileUserId: true },
    });
    if (account) {
        await enqueueBalanceSync(accountNumber, account.mobileUserId, source);
    }
}
