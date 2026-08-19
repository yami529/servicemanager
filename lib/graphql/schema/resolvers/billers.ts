import { GraphQLError } from "graphql";
import { GraphQLContext } from "../../context";
import { prisma } from "@/lib/db/prisma";
import {
  TransactionSource,
  TransactionStatus,
  TransactionType,
  Prisma,
} from "@prisma/client";

const { Decimal } = Prisma;
type Decimal = Prisma.Decimal;
import { getActiveCoreService } from "@/lib/services/core-banking";
import { billerService } from "@/lib/services/billers/biller-service";
import { BillerCacheService } from "@/lib/services/billers/biller-cache-service";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { getRegionCurrency } from "@/lib/config/region-config";
import { generateTransactionReference } from "@/lib/utils/reference-generator";
import { checkTransactionTypeLimit } from "@/lib/services/transactions/transaction-type-limit-gate";

/**
 * Biller Resolvers
 * Following airtime pattern - calls T24 ESB directly
 */
export const billersResolvers = {
  Query: {
    /**
     * Get all billers with endpoints — reads from DB
     */
    billers: async (_: unknown, __: unknown, context: GraphQLContext) => {

      return prisma.biller.findMany({
        include: {
          endpoints: {
            where: { isActive: true },
            orderBy: { name: "asc" }
          }
        },
        orderBy: { name: "asc" },
        take: 100,
      });
    },

    /**
     * Get available billers — reads from DB
     */
    availableBillers: async (_: unknown, __: unknown, context: GraphQLContext) => {

      const regionCurrency = getRegionCurrency(await ConfigurationService.getRegion());
      const billers = await prisma.biller.findMany({
        orderBy: { name: "asc" },
        take: 100,
        include: {
          endpoints: { where: { endpointType: "LOOKUP", isActive: true }, select: { id: true } },
        },
      });

      return billers.map((b: any) => ({
        type: b.slug, // slug IS the type string (e.g. "LWB_POSTPAID")
        name: b.name,
        displayName: b.displayName || b.name,
        description: b.description || null,
        isActive: true,
        supportedCurrencies: [b.currency || regionCurrency],
        defaultCurrency: b.currency || regionCurrency,
        supportsAccountLookup: b.endpoints.length > 0,
      }));
    },

    /**
     * Get specific biller info
     */
    billerInfo: async (
      _: unknown,
      { type }: { type: string },
      context: GraphQLContext
    ) => {

      const billers = await billersResolvers.Query.availableBillers(_, {}, context);
      return billers.find((b: any) => b.type === type) || null;
    },

    /**
     * Lookup account before payment
     * Calls T24 ESB directly
     */
    billerAccountLookup: async (
      _: unknown,
      { input }: { input: { billerType: string; accountNumber: string; accountType?: string } },
      context: GraphQLContext
    ) => {

      const { billerType, accountNumber, accountType } = input;

      try {
        // Call ESB directly (like airtime)
        const result = await billerService.lookupAccount(billerType, {
          accountNumber,
          accountType,
        });

        if (!result.ok) {
          throw new GraphQLError(result.error || "Account lookup failed", {
            extensions: { code: "ESB_ERROR" },
          });
        }

        // Parse and return account details
        return {
          accountNumber,
          customerName: result.data?.customerName || result.data?.name || "Unknown",
          balance: result.data?.balance || result.data?.amount || null,
          status: result.data?.status || "active",
          billerDetails: result.data,
        };
      } catch (error: any) {
        console.error("Biller account lookup error:", error);
        throw new GraphQLError(error.message || "Failed to lookup account", {
          extensions: { code: "ESB_ERROR" },
        });
      }
    },

    /**
     * Get user's biller transactions
     */
    myBillerTransactions: async (
      _: unknown,
      {
        billerType: _billerType,
        status,
        limit = 50,
        offset = 0,
      }: {
        billerType?: string;
        status?: string;
        limit?: number;
        offset?: number;
      },
      context: GraphQLContext
    ) => {

      // Query FdhTransaction for bill payments
      const where: any = {
        initiatedByUserId: context.userId,
        type: TransactionType.BILL_PAYMENT,
      };

      if (status) {
        where.status = status;
      }

      const [transactions, total] = await Promise.all([
        prisma.fdhTransaction.findMany({
          where,
          orderBy: { createdAt: "desc" },
          take: limit,
          skip: offset,
        }),
        prisma.fdhTransaction.count({ where }),
      ]);

      // Map to BillerTransaction format
      return {
        transactions: transactions.map((tx: any) => ({
          id: tx.id,
          ourTransactionId: tx.reference,
          billerType: extractBillerType(tx.description),
          billerName: extractBillerName(tx.description),
          accountNumber: tx.toAccountNumber || "",
          amount: tx.amount.toNumber(),
          currency: tx.currency,
          status: tx.status,
          transactionType: "POST_TRANSACTION",
          accountType: null,
          customerAccountName: null,
          errorMessage: tx.errorMessage,
          errorCode: tx.errorCode,
          requestPayload: null,
          responsePayload: tx.t24Response,
          completedAt: tx.completedAt?.toISOString(),
          createdAt: tx.createdAt.toISOString(),
          updatedAt: tx.updatedAt.toISOString(),
        })),
        total,
        hasMore: offset + transactions.length < total,
      };
    },

    /**
     * Get specific transaction
     */
    billerTransaction: async (
      _: unknown,
      { id }: { id: string },
      context: GraphQLContext
    ) => {

      const transaction = await prisma.fdhTransaction.findUnique({
        where: { id },
      });

      if (!transaction || transaction.initiatedByUserId !== context.userId) {
        throw new GraphQLError("Transaction not found or access denied", {
          extensions: { code: "NOT_FOUND" },
        });
      }

      return {
        id: transaction.id,
        ourTransactionId: transaction.reference,
        billerType: extractBillerType(transaction.description),
        billerName: extractBillerName(transaction.description),
        accountNumber: transaction.toAccountNumber || "",
        amount: transaction.amount.toNumber(),
        currency: transaction.currency,
        status: transaction.status,
        transactionType: "POST_TRANSACTION",
        accountType: null,
        customerAccountName: null,
        errorMessage: transaction.errorMessage,
        errorCode: transaction.errorCode,
        requestPayload: null,
        responsePayload: transaction.t24Response,
        completedAt: transaction.completedAt?.toISOString(),
        createdAt: transaction.createdAt.toISOString(),
        updatedAt: transaction.updatedAt.toISOString(),
      };
    },

    /**
     * Get all biller transactions (Admin only)
     */
    billerTransactions: async (
      _: unknown,
      {
        limit = 100,
        offset = 0,
      }: {
        limit?: number;
        offset?: number;
      },
      context: GraphQLContext
    ) => {

      const [transactions, totalCount] = await Promise.all([
        prisma.billerTransaction.findMany({
          include: { biller: true },
          orderBy: { createdAt: "desc" },
          take: limit,
          skip: offset,
        }),
        prisma.billerTransaction.count(),
      ]);

      return {
        transactions: transactions.map((tx: any) => ({
          ...tx,
          billerType: tx.biller.slug, // slug IS the type string
          billerName: tx.biller.name,
          amount: tx.amount ? Number(tx.amount) : 0,
        })),
        totalCount,
      };
    },

    /**
     * Get biller transaction statistics (Admin only)
     */
    billerTransactionStats: async (
      _: unknown,
      args: { dateFrom?: string; dateTo?: string },
      context: GraphQLContext
    ) => {

      const now = new Date();
      const defaultFrom = new Date(now.getFullYear(), now.getMonth(), 1);
      const defaultTo = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

      const dateFrom = args.dateFrom ? new Date(args.dateFrom) : defaultFrom;
      const dateTo = args.dateTo ? new Date(args.dateTo) : defaultTo;

      const [stats, billers] = await Promise.all([
        prisma.billerTransaction.groupBy({
          by: ["billerId", "status"],
          where: { createdAt: { gte: dateFrom, lte: dateTo } },
          _count: { _all: true },
        }),
        prisma.biller.findMany({ select: { id: true, slug: true } }),
      ]);

      const billerSlugById = new Map(billers.map((b: any) => [b.id, b.slug]));

      return stats.map((stat: any) => ({
        billerType: billerSlugById.get(stat.billerId) ?? stat.billerId, // slug IS the type string
        status: stat.status,
        count: stat._count._all,
      }));
    },
  },

  Mutation: {
    /**
     * Process biller payment
     * Following airtime pattern - calls ESB directly
     */
    billerPayment: async (
      _: unknown,
      { input }: { input: any },
      context: GraphQLContext
    ) => {

      const regionCurrency = getRegionCurrency(await ConfigurationService.getRegion());
      const {
        billerType,
        accountNumber,
        amount: amountInput,
        debitAccount,
        debitAccountType,
        currency = regionCurrency,
        accountType,
        creditAccount,
        creditAccountType,
        customerAccountNumber,
        customerAccountName,
      } = input;

      const amount = new Decimal(amountInput);

      if (amount.lte(0)) {
        throw new GraphQLError("Amount must be greater than zero", {
          extensions: { code: "BAD_USER_INPUT" },
        });
      }

      // Verify account ownership
      const sourceAccount = await prisma.mobileUserAccount.findFirst({
        where: {
          accountNumber: debitAccount,
          mobileUserId: context.userId,
        },
      });

      if (!sourceAccount) {
        throw new GraphQLError("Source account not found or unauthorized", {
          extensions: { code: "NOT_FOUND" },
        });
      }

      const typeLimitCheck = await checkTransactionTypeLimit({
        accountNumber: sourceAccount.accountNumber,
        categoryId: sourceAccount.categoryId,
        sourceAccountContext: sourceAccount.context,
        isBillerOrAirtime: true,
        amount,
      });
      if (!typeLimitCheck.valid) {
        return {
          success: false,
          message: `${typeLimitCheck.reason}${typeLimitCheck.limit ? ` (limit: ${typeLimitCheck.limit})` : ""}`,
          transactionId: null,
          reference: null,
          status: "FAILED",
        };
      }

      const reference = generateTransactionReference();

      // Look up biller name from cache (slug = billerType, e.g. "LWB_POSTPAID")
      const billerRecord = await BillerCacheService.getBySlug(billerType);
      const billerDisplayName = billerRecord?.name || billerType;
      const outboundSuspense = billerRecord?.suspenseAccount?.trim()
        || await ConfigurationService.getWalletSuspenseAccount();

      // Create transaction record (like airtime)
      const transaction = await prisma.fdhTransaction.create({
        data: {
          type: TransactionType.BILL_PAYMENT,
          source: TransactionSource.MOBILE_BANKING,
          reference,
          status: TransactionStatus.PENDING,
          amount,
          currency: sourceAccount.currency,
          description: `${billerDisplayName} - ${sourceAccount.currency} ${amount.toNumber().toLocaleString()} to ${accountNumber} from ${sourceAccount.accountNumber}`,
          fromAccountNumber: sourceAccount.accountNumber,
          toAccountNumber: accountNumber,
          initiatedByUserId: context.userId,
        },
      });

      try {
        // 1. FUND RESERVATION: Move funds to biller suspense account
        const reservationResult = await (await getActiveCoreService()).transferFunds({
          fromAccount: sourceAccount.accountNumber,
          toAccount: outboundSuspense,
          amount: amount.toString(), // amount is Decimal
          currency: currency,
          reference: `RES-${reference}`,
          description: `Biller Reservation: ${billerType}`,
          transferType: "BILLER_RESERVATION" as any
        });

        if (!reservationResult.success) {
          // Return T24 error directly as requested
          const errorMessage = reservationResult.message || "Fund reservation failed";

          await prisma.fdhTransaction.update({
            where: { id: transaction.id },
            data: {
              status: TransactionStatus.FAILED,
              errorMessage,
              errorCode: reservationResult.errorCode
            }
          });

          return {
            success: false,
            message: errorMessage, // Sending T24 error to user
            transactionId: transaction.id,
            reference,
            status: "FAILED"
          };
        }

        // 2. EXECUTE BILLER PAYMENT
        // Call ESB directly (like airtime)
        let result;
        try {
          result = await billerService.processPayment(billerType, {
            accountNumber,
            amount: amount.toNumber(),
            currency,
            debitAccount,
            debitAccountType,
            creditAccount,
            creditAccountType,
            customerAccountNumber,
            customerAccountName,
            externalTxnId: reservationResult.coreReference || reference,
            accountType,
          });
        } catch (billerError: any) {
          // 3. REVERSAL ON EXCEPTION
          console.warn(`[BillerResolver] Biller threw error, reversing funds: Suspense ${outboundSuspense} -> ${sourceAccount.accountNumber}`);
          try {
            await (await getActiveCoreService()).transferFunds({
              fromAccount: outboundSuspense,
              toAccount: sourceAccount.accountNumber,
              amount: amount.toString(),
              currency: currency,
              reference: `REV-${reference}`,
              description: `Reversal: ${billerType} Failed`,
              transferType: "BILLER_REVERSAL" as any
            });
          } catch (reversalError) {
            console.error(`[BillerResolver] CRITICAL: Fund reversal failed!`, reversalError);
          }
          throw billerError; // Let outer catch handle the transaction update
        }

        if (result.ok) {
          // Update transaction status
          await prisma.fdhTransaction.update({
            where: { id: transaction.id },
            data: {
              status: TransactionStatus.COMPLETED,
              t24Reference: reference,
              t24Response: result.data,
            },
          });

          return {
            success: true,
            message: "Bill payment successful",
            transactionId: transaction.id,
            reference,
            status: "COMPLETED",
            transaction: {
              id: transaction.id,
              ourTransactionId: reference,
              billerType,
              billerName: billerType.replace(/_/g, " "),
              accountNumber,
              amount: amount.toNumber(),
              currency: sourceAccount.currency,
              status: "COMPLETED",
              transactionType: "POST_TRANSACTION",
              accountType,
              customerAccountName,
              errorMessage: null,
              errorCode: null,
              requestPayload: null,
              responsePayload: result.data,
              completedAt: new Date().toISOString(),
              createdAt: transaction.createdAt.toISOString(),
              updatedAt: new Date().toISOString(),
            },
          };
        } else {
          // 3b. REVERSAL ON LOGICAL FAILURE
          try {
            await (await getActiveCoreService()).transferFunds({
              fromAccount: outboundSuspense,
              toAccount: sourceAccount.accountNumber,
              amount: amount.toString(),
              currency: currency,
              reference: `REV-${reference}`,
              description: `Reversal: ${billerType} Failed`,
              transferType: "BILLER_REVERSAL" as any
            });
          } catch (reversalError) {
            console.error(`[BillerResolver] CRITICAL: Fund reversal failed!`, reversalError);
          }

          const errorMessage = result.error || "Failed to process bill payment";

          await prisma.fdhTransaction.update({
            where: { id: transaction.id },
            data: {
              status: TransactionStatus.FAILED,
              errorMessage,
            },
          });

          return {
            success: false,
            message: errorMessage,
            transactionId: transaction.id,
            reference,
            status: "FAILED",
            transaction: {
              id: transaction.id,
              ourTransactionId: reference,
              billerType,
              billerName: billerType.replace(/_/g, " "),
              accountNumber,
              amount: amount.toNumber(),
              currency: sourceAccount.currency,
              status: "FAILED",
              transactionType: "POST_TRANSACTION",
              accountType,
              customerAccountName,
              errorMessage,
              errorCode: null,
              requestPayload: null,
              responsePayload: result.data,
              completedAt: null,
              createdAt: transaction.createdAt.toISOString(),
              updatedAt: new Date().toISOString(),
            },
          };
        }
      } catch (error: any) {
        console.error("Bill payment error:", error);

        await prisma.fdhTransaction.update({
          where: { id: transaction.id },
          data: {
            status: TransactionStatus.FAILED,
            errorMessage: error.message,
          },
        });

        return {
          success: false,
          message: error.message || "An unexpected error occurred",
          transactionId: transaction.id,
          reference,
          status: "FAILED",
        };
      }
    },
  },

  Biller: {
    async approvalLock(parent: { id: string | number }, _: unknown, context: GraphQLContext) {
      const { getApprovalLockLoader } = await import("@/lib/graphql/dataloaders");
      return getApprovalLockLoader(context.loaders, "Biller").load(String(parent.id));
    },
  },
};

// Helper functions
function extractBillerType(description: string): string {
  const match = description.match(/Bill payment: (\w+)/);
  return match ? match[1] : "UNKNOWN";
}

function extractBillerName(description: string): string {
  const type = extractBillerType(description);
  return type.replace(/_/g, " ");
}
