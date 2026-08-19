import { prisma } from "@/lib/db/prisma";
import { pubsub, EVENTS } from "@/lib/graphql/pubsub";
import { getMobileCategoryFilter } from "@/lib/graphql/account-category-filter";

/**
 * Helper function to publish account updates via GraphQL subscription
 * This notifies subscribed clients (admin UI) that accounts have changed
 */
export async function publishAccountsUpdate(userId: number): Promise<void> {
    try {
        const accounts = await prisma.mobileUserAccount.findMany({
            where: {
                mobileUserId: userId,
                ...await getMobileCategoryFilter(),
            },
            orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
        });

        pubsub.publish(EVENTS.ACCOUNTS_UPDATED, {
            userId: userId.toString(),
            accounts: accounts.map((account: any) => ({
                id: account.id.toString(),
                context: account.context,
                accountNumber: account.accountNumber,
                accountName: account.accountName,
                accountType: account.accountType,
                currency: account.currency,
                categoryId: account.categoryId,
                categoryName: account.categoryName,
                accountStatus: account.accountStatus,
                holderName: account.holderName,
                nickName: account.nickName,
                balance: account.balance?.toString() || null,
                workingBalance: account.workingBalance?.toString() || null,
                frozen: account.frozen,
                isHidden: account.isHidden,
                isPrimary: account.isPrimary,
                isActive: account.isActive,
                createdAt: account.createdAt.toISOString(),
                updatedAt: account.updatedAt.toISOString(),
            })),
            timestamp: new Date().toISOString(),
        });
    } catch (error) {
        console.error(`Failed to publish accounts update for user ${userId}:`, error);
    }
}
