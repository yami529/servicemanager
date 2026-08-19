/**
 * Statement Request GraphQL Resolver
 *
 * Handles statement requests with PDF/Excel/CSV format support
 * and direct statement data retrieval for mobile interim statements
 */

import { GraphQLError } from 'graphql';
import { prisma } from '@/lib/db/prisma';
import type { GraphQLContext } from '@/lib/graphql/context';
import { getActiveCoreService } from '@/lib/services/core-banking';
import { internal } from "@/lib/graphql/errors";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { getRegionCurrency } from "@/lib/config/region-config";
import { enqueueStatementRequest } from "@/lib/services/background/statement-request";

async function assertUserOwnsAccount(
    context: GraphQLContext,
    accountNumber: string
): Promise<void> {
    const accounts = await prisma.mobileUserAccount.findMany({
        where: {
            mobileUserId: context.mobileUser!.id,
            accountNumber,
        },
    });

    if (accounts.length === 0) {
        throw new GraphQLError('You do not own this account', {
            extensions: { code: 'FORBIDDEN' },
        });
    }
}

export const statementResolvers = {
    Query: {
        getAccountStatement: async (
            _: any,
            args: {
                accountNumber: string;
                startDate: string;
                endDate: string;
            },
            context: GraphQLContext
        ) => {
            try {
                await assertUserOwnsAccount(context, args.accountNumber);
                const regionCurrency = getRegionCurrency(await ConfigurationService.getRegion());

                const statementResult = await (await getActiveCoreService()).getStatement(
                    args.accountNumber,
                    args.startDate,
                    args.endDate,
                );

                if (!statementResult.ok || !statementResult.data) {
                    return {
                        success: false,
                        transactions: [],
                        currency: regionCurrency,
                        message: statementResult.error || "Failed to fetch statement",
                        errorCode: null,
                    };
                }

                const s = statementResult.data;
                return {
                    success: true,
                    transactions: s.transactions.map((tx) => ({
                        ...tx,
                        debit: tx.debit?.toString() ?? null,
                        credit: tx.credit?.toString() ?? null,
                        balance: tx.balance.toString(),
                    })),
                    openingBalance: s.openingBalance?.toString() ?? null,
                    closingBalance: s.closingBalance?.toString() ?? null,
                    currency: s.currency,
                    message: null,
                    errorCode: null,
                };
            } catch (error) {
                if (error instanceof GraphQLError) throw error;

                console.error('[StatementResolver] ❌ getAccountStatement failed:', error);
                throw new GraphQLError('Failed to fetch account statement', {
                    extensions: {
                        code: 'INTERNAL_SERVER_ERROR',
                        originalError: error instanceof Error ? error.message : String(error),
                    },
                });
            }
        },
    },
    Mutation: {
        requestStatement: async (
            _: any,
            args: {
                accountNumber: string;
                startDate: string;
                endDate: string;
                format: 'PDF' | 'EXCEL' | 'CSV';
            },
            context: GraphQLContext
        ) => {
            try {
                // 1. Get user with profile data
                const user = await prisma.mobileUser.findUnique({
                    where: { id: context.mobileUser!.id },
                    include: { profile: true },
                });

                if (!user || !user.profile) {
                    throw new GraphQLError('User profile not found', {
                        extensions: { code: 'NOT_FOUND' },
                    });
                }

                if (!user.profile.email) {
                    throw new GraphQLError('User profile email not found', {
                        extensions: { code: 'NOT_FOUND' },
                    });
                }

                // 2. Verify user owns the account
                const ownsAccount = await prisma.mobileUserAccount.count({
                    where: {
                        mobileUserId: user.id,
                        accountNumber: args.accountNumber,
                    },
                });

                if (ownsAccount === 0) {
                    throw new GraphQLError('You do not own this account', {
                        extensions: { code: 'FORBIDDEN' },
                    });
                }

                // 3. Queue background generation/email job
                const jobId = await enqueueStatementRequest({
                    mobileUserId: user.id,
                    accountNumber: args.accountNumber,
                    startDate: args.startDate,
                    endDate: args.endDate,
                    format: args.format,
                });

                return {
                    success: true,
                    message: `Statement request received. You will receive ${args.format} format by email shortly.`,
                    jobId,
                };
            } catch (error) {
                console.error('[StatementResolver] ❌ Statement request failed:', error);

                if (error instanceof GraphQLError) {
                    internal("Operation failed. Please try again.");
                }

                throw new GraphQLError('Failed to process statement request', {
                    extensions: {
                        code: 'INTERNAL_SERVER_ERROR',
                        originalError: error instanceof Error ? error.message : String(error),
                    },
                });
            }
        },
    },
};
