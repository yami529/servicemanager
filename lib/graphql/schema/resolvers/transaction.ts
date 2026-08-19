import { AuditStatus, AuditUserType } from '@/types/enums';
import { getActiveCoreService } from "@/lib/services/core-banking";
import { transactionResolvers as proxyTransactionResolvers } from "@/lib/graphql/resolvers/transactions";
import { prisma } from "@/lib/db/prisma";
import { accountEvents, AccountEvent } from "@/lib/events/account-events";
import { MobileUserContext, TransactionStatus } from "@prisma/client";
import { normalizeMiniStatementTransaction } from '@/lib/services/mini-statement-normalizer';
import { ConfigurationService } from '@/lib/services/configuration-service';
import { getRegionCurrency } from '@/lib/config/region-config';
import { TransactionService } from '@/lib/services/transactions/transaction-service';
import { forbidden } from "@/lib/graphql/errors";
import { hasPermission } from "@/lib/auth/acl";
import type { GraphQLContext } from "@/lib/graphql/context";

export const transactionResolvers = {
  Query: {
    /**
     * Fetch transactions for a specific account from T24
     */
    accountTransactions: async (
      _parent: any,
      args: { accountNumber: string },
      context: GraphQLContext
    ) => {
      const { accountNumber } = args;

      if (!accountNumber) {
        return {
          transactions: [],
          totalCount: 0,
          accountNumber: "",
          balance: null,
          status: "error",
        };
      }

      // Ownership / authorization check before touching core banking
      if (context.adminUserId) {
        const allowed = await hasPermission(context.adminUserId, "transactions", "read");
        if (!allowed) {
          forbidden("Permission denied: transactions:read");
        }
      } else if (context.mobileUser?.id) {
        const ownsAccount = await prisma.mobileUserAccount.findFirst({
          where: {
            accountNumber,
            mobileUserId: context.mobileUser.id,
          },
          select: { id: true },
        });
        if (!ownsAccount) {
          forbidden("You do not have access to this account's transactions");
        }
      } else {
        forbidden("Authentication required");
      }

      // 1. Determine account type first
      const account = await prisma.mobileUserAccount.findFirst({
        where: { accountNumber },
        select: { id: true, mobileUserId: true, balance: true, context: true }
      });

      // Special handling for Wallets: Use internal ledger instead of T24
      if (account && account.context === MobileUserContext.WALLET) {
        const [miniStatementLimit, region] = await Promise.all([
          ConfigurationService.getMiniStatementLimit(),
          ConfigurationService.getRegion(),
        ]);
        const regionCurrency = getRegionCurrency(region);
        const transactions = await prisma.fdhTransaction.findMany({
          where: {
            OR: [
              { fromAccountNumber: accountNumber },
              { toAccountNumber: accountNumber }
            ],
            // Only show relevant statuses
            status: { in: [TransactionStatus.COMPLETED, TransactionStatus.PENDING] }
          },
          orderBy: { createdAt: 'desc' },
          take: miniStatementLimit
        });

        const mappedTransactions = transactions.map((txn: any) => {
          const isCredit = txn.toAccountNumber === accountNumber;
          const amountStr = txn.amount.toString();

          return normalizeMiniStatementTransaction({
            transactionId: txn.id,
            accountNumber,
            transactionDate: txn.createdAt.toISOString(),
            valueDate: (txn.completedAt || txn.createdAt).toISOString(),
            amount: amountStr,
            debitAmount: !isCredit ? amountStr : undefined,
            creditAmount: isCredit ? amountStr : undefined,
            type: txn.type,
            description: txn.description,
            reference: txn.reference,
            balance: undefined,
            currency: txn.currency,
            status: txn.status,
            narrative: txn.description,
          }, regionCurrency);
        });

        return {
          transactions: mappedTransactions,
          totalCount: mappedTransactions.length,
          accountNumber,
          balance: account.balance?.toString() || "0",
          status: "success"
        };
      }

      // 2. Fetch transactions and balance in parallel
      const coreService = await getActiveCoreService();
      const [txnResult, balanceResult] = await Promise.all([
        coreService.getTransactions(accountNumber),
        coreService.getBalance(accountNumber),
      ]);

      if (!txnResult.ok) {
        console.error(
          `Failed to fetch transactions for ${accountNumber}:`,
          txnResult.error
        );
        return {
          transactions: [],
          totalCount: 0,
          accountNumber,
          balance: balanceResult.data?.workingBalance || null,
          status: "error",
        };
      }

      const transactions = txnResult.data?.transactions || [];

      // Fire-and-forget: cache IRIS transactions locally so proofOfPayment can find them.
      TransactionService.syncMiniStatementTransactions(accountNumber, transactions).catch((err) => {
        console.error("[accountTransactions] Failed to sync mini-statement to fdhTransaction:", err);
      });

      const response = {
        transactions,
        totalCount: transactions.length,
        accountNumber,
        balance: balanceResult.data?.workingBalance || null,
        status: "success",
      };

      return response;
    },

    // Add proxy transaction queries (renamed to avoid conflicts)
    proxyTransaction: proxyTransactionResolvers.Query.transaction,
    proxyTransactionByReference: proxyTransactionResolvers.Query.transactionByReference,
    proofOfPayment: proxyTransactionResolvers.Query.proofOfPayment,
    proxyTransactions: proxyTransactionResolvers.Query.transactions,
    proxyAccountTransactions: proxyTransactionResolvers.Query.accountTransactions,
  },

  Mutation: {
    // Add proxy transaction mutations
    ...proxyTransactionResolvers.Mutation,
  },

  // Add Transaction type resolver (only statusHistory, others are direct fields)
  Transaction: {
    statusHistory: proxyTransactionResolvers.Transaction.statusHistory,
  },
};
