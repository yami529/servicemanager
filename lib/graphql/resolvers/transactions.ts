import { GraphQLError } from "graphql";
import { GraphQLContext } from "../context";
import { badRequest, forbidden, notFound } from "@/lib/graphql/errors";
import { prisma } from "@/lib/db/prisma";
import {
  MobileUserContext,
  Prisma,
  TransferType,
  TransactionSource,
  TransactionStatus,
  TransactionType,
} from "@prisma/client";
import { getActiveCoreService } from "@/lib/services/core-banking";
import { redis } from "@/lib/db/redis";
import { TransactionService } from "@/lib/services/transactions/transaction-service";
import { paginationArgs, buildPageInfo } from "@/lib/utils/pagination";
import { OtpService, OtpPurpose } from "@/lib/services/otp-service";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { getRegionCurrency } from "@/lib/config/region-config";

const { Decimal } = Prisma;
type Decimal = Prisma.Decimal;

export const transactionResolvers = {
  Transaction: {
    toAccountName: async (parent: any, _: any, { loaders }: GraphQLContext) => {
      // If already populated, return it
      if (parent.toAccountName) return parent.toAccountName;

      // Use TransactionService to resolve the name
      const name = await TransactionService.resolveRecipientName(
        parent.toAccountNumber,
        parent.transferType,
        loaders
      );

      return name || parent.toBankName || null;
    },
    fromAccount: async (parent: any) => {
      if (!parent.fromAccountNumber) return null;
      return (
        parent.fromAccount ||
        (await prisma.mobileUserAccount.findFirst({
          where: { accountNumber: parent.fromAccountNumber },
        }))
      );
    },
    toAccount: async (parent: any) => {
      // Best effort resolution since toAccount is not a strict relation anymore
      if (!parent.toAccountNumber) return null;
      return await prisma.mobileUserAccount.findFirst({
        where: { accountNumber: parent.toAccountNumber }
      });
    },
    initiatedBy: async (parent: any) => {
      if (!parent.initiatedByUserId) return null;
      return (
        parent.initiatedBy ||
        (await prisma.mobileUser.findUnique({
          where: { id: parent.initiatedByUserId },
        }))
      );
    },
    statusHistory: async (parent: any) => {
      return (
        parent.statusHistory ||
        (await prisma.fdhTransactionStatusHistory.findMany({
          where: { transactionId: parent.id },
          orderBy: { createdAt: "asc" },
        }))
      );
    },
  },
  Query: {
    transaction: async (
      _: any,
      { id }: { id: string },
      context: GraphQLContext
    ) => {
      const transaction = await prisma.fdhTransaction.findUnique({
        where: { id },
        include: {
          initiatedBy: true,
          statusHistory: true,
        },
      });

      if (!transaction) return notFound("Transaction");

      // Authorization: mobile users can only see their own transactions
      if (context.mobileUser) {
        // Check if user initiated the transaction
        const initiatedByUser = transaction.initiatedByUserId === context.mobileUser.id;

        // Check if user owns the source account
        let ownsSourceAccount = false;
        if (transaction.fromAccountNumber) {
          const sourceAccount = await prisma.mobileUserAccount.findFirst({
            where: {
              accountNumber: transaction.fromAccountNumber,
              mobileUserId: context.mobileUser.id,
            },
          });
          ownsSourceAccount = !!sourceAccount;
        }

        const hasAccess = initiatedByUser || ownsSourceAccount;
        if (!hasAccess) return forbidden();
      }

      return transaction;
    },

    transactionByReference: async (
      _: any,
      { reference, accountNumber }: { reference: string; accountNumber?: string },
      context: GraphQLContext
    ) => {
      const transaction = await prisma.fdhTransaction.findUnique({
        where: { reference },
        include: {
          initiatedBy: true,
          statusHistory: true,
        },
      });

      if (transaction) return transaction;

      // Local miss: try core banking if the caller supplied an account number.
      if (!accountNumber) return null;

      // Authorize mobile users to access only their own accounts.
      if (context.mobileUser) {
        const ownsAccount = await prisma.mobileUserAccount.findFirst({
          where: {
            accountNumber,
            mobileUserId: context.mobileUser.id,
          },
        });
        if (!ownsAccount) return forbidden();
      }

      const coreService = await getActiveCoreService();
      const result = await coreService.getTransactionByReference(accountNumber, reference);

      if (!result.ok) {
        throw new GraphQLError(result.error || "Transaction not found", {
          extensions: { code: "STATEMENT_REQUIRED" },
        });
      }

      const tx = result.data!;
      const amount = new Decimal(tx.debit ?? tx.credit ?? 0);
      const txDate = tx.date || tx.valueDate || new Date().toISOString();
      const regionCurrency = getRegionCurrency(await ConfigurationService.getRegion());

      return {
        id: `EXT-${reference}`,
        reference,
        type: tx.debit ? TransactionType.DEBIT : tx.credit ? TransactionType.CREDIT : TransactionType.TRANSFER,
        source: TransactionSource.API,
        status: TransactionStatus.COMPLETED,
        amount,
        currency: regionCurrency,
        description: tx.description || tx.narration || "",
        fromAccountNumber: accountNumber,
        t24Reference: reference,
        retryCount: 0,
        maxRetries: 0,
        isReversal: false,
        statusHistory: [],
        createdAt: new Date(txDate),
        updatedAt: new Date(txDate),
        completedAt: new Date(txDate),
      };
    },

    transactions: async (
      _: any,
      {
        filter,
        page = 1,
        limit = 20,
      }: {
        filter?: any;
        page?: number;
        limit?: number;
      },
      context: GraphQLContext
    ) => {
      let where: Prisma.FdhTransactionWhereInput = {};

      if (filter) {
        if (filter.status) where.status = filter.status;
        if (filter.type) where.type = filter.type;
        if (filter.source) where.source = filter.source;
        if (filter.context) where.transferContext = filter.context;
        if (filter.dateFrom || filter.dateTo) {
          where.createdAt = {};
          if (filter.dateFrom) where.createdAt.gte = new Date(filter.dateFrom);
          if (filter.dateTo) where.createdAt.lte = new Date(filter.dateTo);
        }
        if (filter.minAmount || filter.maxAmount) {
          where.amount = {};
          if (filter.minAmount)
            where.amount.gte = new Decimal(filter.minAmount);
          if (filter.maxAmount)
            where.amount.lte = new Decimal(filter.maxAmount);
        }
        if (filter.accountId) {
          const account = await prisma.mobileUserAccount.findUnique({
            where: { id: filter.accountId },
          });
          if (account) {
            where.OR = [
              { fromAccountNumber: account.accountNumber },
              { toAccountNumber: account.accountNumber },
            ];
          } else {
            // Force empty result
            where.id = "0";
          }
        }
        if (filter.search) {
          where.OR = [
            { reference: { contains: filter.search, mode: "insensitive" } },
            { description: { contains: filter.search, mode: "insensitive" } },
            {
              fromAccountNumber: {
                contains: filter.search,
                mode: "insensitive",
              },
            },
            {
              toAccountNumber: { contains: filter.search, mode: "insensitive" },
            },
          ];
        }
      }

      // Security: Mobile users can only see their own transactions
      if (context.mobileUser) {
        const accountNumbers = await TransactionService.getUserAccountNumbers(context.mobileUser.id);

        const ownershipCondition: Prisma.FdhTransactionWhereInput = {
          OR: [
            { initiatedByUserId: context.mobileUser.id },
            { fromAccountNumber: { in: accountNumbers } },
            { toAccountNumber: { in: accountNumbers } },
          ],
        };

        // Combine with existing filters using AND. 
        // We create a new object to avoid circular references or issues, 
        // ensuring we wrap previous logic effectively.
        // Note: If where was empty, this is essentially just ownershipCondition.
        // But to be safe and simple:
        const existingWhere = { ...where };
        where = {
          AND: [existingWhere, ownershipCondition],
        };
      }

      const [transactions, totalCount] = await Promise.all([
        prisma.fdhTransaction.findMany({
          where,
          include: { statusHistory: true },
          orderBy: { createdAt: "desc" },
          ...paginationArgs(page, limit),
        }),
        prisma.fdhTransaction.count({ where }),
      ]);

      return { transactions, totalCount, pageInfo: buildPageInfo(page, limit, totalCount) };
    },

    accountTransactions: async (
      _: any,
      {
        accountId,
        page = 1,
        limit = 20,
      }: { accountId: number; page?: number; limit?: number },
      context: GraphQLContext
    ) => {
      const account = await prisma.mobileUserAccount.findUnique({
        where: { id: accountId },
      });

      if (!account) return notFound("Account");

      // Verify account ownership for mobile users
      if (context.mobileUser && account.mobileUserId !== context.mobileUser.id) return forbidden();

      const where: Prisma.FdhTransactionWhereInput = {
        OR: [{ fromAccountNumber: account.accountNumber }, { toAccountNumber: account.accountNumber }],
      };

      const [transactions, totalCount, balanceResult] = await Promise.all([
        prisma.fdhTransaction.findMany({
          where,
          include: { statusHistory: true },
          orderBy: { createdAt: "desc" },
          ...paginationArgs(page, limit),
        }),
        prisma.fdhTransaction.count({ where }),
        (await getActiveCoreService()).getBalance(account.accountNumber)
      ]);

      const response = {
        transactions,
        totalCount,
        balance: balanceResult?.data?.workingBalance || null,
        pageInfo: buildPageInfo(page, limit, totalCount),
      };

      console.log(`[proxyAccountTransactions] Returning data for ${account.accountNumber}:`, {
        ...response,
        transactions: response.transactions.slice(0, 2), // Log only first 2 for brevity
        totalTransactions: response.transactions.length
      });

      return response;
    },

    walletTransactions: async (
      _: any,

      {
        walletId,
        page = 1,
        limit = 20,
      }: { walletId: number; page?: number; limit?: number },
      context: GraphQLContext
    ) => {
      // Verify wallet ownership for mobile users
      if (context.mobileUser && walletId !== context.mobileUser.id) return forbidden();

      // Find the user's wallet account
      const walletAccount = await prisma.mobileUserAccount.findFirst({
        where: {
          mobileUserId: walletId,
          context: MobileUserContext.WALLET
        }
      });

      const where: Prisma.FdhTransactionWhereInput = {};

      if (walletAccount) {
        where.OR = [{ fromAccountNumber: walletAccount.accountNumber }, { toAccountNumber: walletAccount.accountNumber }];
      } else {
        // No wallet account found, return empty
        where.id = "0";
      }

      const [transactions, totalCount] = await Promise.all([
        prisma.fdhTransaction.findMany({
          where,
          include: { statusHistory: true },
          orderBy: { createdAt: "desc" },
          ...paginationArgs(page, limit),
        }),
        prisma.fdhTransaction.count({ where }),
      ]);

      return { transactions, totalCount, pageInfo: buildPageInfo(page, limit, totalCount) };
    },

    proofOfPayment: async (
      _: any,
      { reference, accountNumber }: { reference: string; accountNumber?: string | null },
      context: GraphQLContext
    ) => {
      // 1. Fetch transaction by reference, t24Reference, or id.  Mobile clients
      // sometimes pass a different identifier than the local DB reference.
      const transaction = await prisma.fdhTransaction.findFirst({
        where: {
          OR: [
            { reference },
            { t24Reference: reference },
            { id: reference },
          ],
        },
        include: {
          initiatedBy: true,
        },
      });

      if (!transaction) {
        // Fallback: query core banking when the transaction is not in our local table.
        const userAccountNumbers = await TransactionService.getUserAccountNumbers(context.mobileUser!.id);

        let candidateAccounts: string[];
        if (accountNumber) {
          if (!userAccountNumbers.includes(accountNumber)) {
            return forbidden();
          }
          candidateAccounts = [accountNumber];
        } else {
          // Fast path: the account used for a recently-created transaction is
          // cached when the FdhTransaction row is written.
          const cachedAccount = await redis.get(`pop:account:${reference}`);
          if (cachedAccount && userAccountNumbers.includes(cachedAccount)) {
            candidateAccounts = [cachedAccount];
          } else {
            candidateAccounts = userAccountNumbers;
          }
        }

        if (candidateAccounts.length === 0) {
          return notFound("Transaction");
        }

        const coreService = await getActiveCoreService();
        const region = await ConfigurationService.getRegion();
        const currency = getRegionCurrency(region);

        for (const acct of candidateAccounts) {
          const coreResult = await coreService.getTransactionByReference(acct, reference);
          if (!coreResult.ok || !coreResult.data) continue;

          const tx = coreResult.data;
          const sender = await prisma.mobileUser.findUnique({
            where: { id: context.mobileUser!.id },
            include: { profile: true },
          });
          const senderName = sender?.profile
            ? `${sender.profile.firstName} ${sender.profile.lastName}`.trim()
            : context.mobileUser!.username;

          const amount = new Decimal(Math.abs(tx.debit ?? tx.credit ?? 0));
          const type = tx.debit
            ? TransactionType.DEBIT
            : tx.credit
            ? TransactionType.CREDIT
            : TransactionType.TRANSFER;

          return {
            transactionId: tx.reference,
            reference: tx.reference,
            t24Reference: tx.reference,
            type,
            status: TransactionStatus.COMPLETED,
            amount,
            currency,
            description: tx.description,
            createdAt: new Date(tx.date),
            completedAt: new Date(tx.date),

            fromAccountNumber: acct,
            fromAccountName: senderName,
            toAccountNumber: null,
            toAccountName: null,

            billerName: null,
            billerType: null,
            externalReference: tx.reference,

            fee: new Decimal(0),
            memo: tx.narration ?? tx.description,
          };
        }

        return notFound("Transaction");
      }

      // 2. Authorization: Ensure user is the initiator or the owner of the involved accounts
      const isInitiator = transaction.initiatedByUserId === context.mobileUser!.id;

      const accountNumbers = await TransactionService.getUserAccountNumbers(context.mobileUser!.id);
      const isInvolved = (transaction.fromAccountNumber && accountNumbers.includes(transaction.fromAccountNumber)) ||
        (transaction.toAccountNumber && accountNumbers.includes(transaction.toAccountNumber));

      if (!isInitiator && !isInvolved) return forbidden();

      // 3. Fetch Biller Details if applicable
      let billerTxn: any = null;
      if (transaction.type === TransactionType.AIRTIME || transaction.type === TransactionType.BILL_PAYMENT) {
        billerTxn = await prisma.billerTransaction.findUnique({
          where: { ourTransactionId: transaction.reference },
          include: { biller: true }
        });
      }

      // 4. Resolve sender name from profile
      const sender = await prisma.mobileUser.findUnique({
        where: { id: context.mobileUser!.id },
        include: { profile: true },
      });
      const senderName = sender?.profile
        ? `${sender.profile.firstName} ${sender.profile.lastName}`.trim()
        : context.mobileUser!.username;

      // 5. For FDH internal transfers, look up recipient name
      let recipientName: string | null = null;
      if (
        (transaction.transferType === TransferType.FDH_BANK ||
          transaction.transferType === TransferType.FDH_WALLET ||
          transaction.transferType === TransferType.SELF) &&
        transaction.toAccountNumber
      ) {
        const recipientAccount = await prisma.mobileUserAccount.findFirst({
          where: { accountNumber: transaction.toAccountNumber },
          select: {
            holderName: true,
            accountName: true,
            mobileUser: {
              select: {
                profile: {
                  select: { firstName: true, lastName: true }
                }
              }
            }
          }
        });

        if (recipientAccount) {
          const firstName = recipientAccount.mobileUser?.profile?.firstName || '';
          const lastName = recipientAccount.mobileUser?.profile?.lastName || '';
          const profileName = `${firstName} ${lastName}`.trim();

          if (profileName) {
            recipientName = profileName;
          } else {
            recipientName = recipientAccount.holderName || null;
          }
        }
      }

      // 5. Map to ProofOfPayment
      return {
        transactionId: transaction.id,
        reference: transaction.reference,
        t24Reference: transaction.t24Reference,
        type: transaction.type,
        status: transaction.status,
        amount: transaction.amount,
        currency: transaction.currency,
        description: transaction.description,
        createdAt: transaction.createdAt,
        completedAt: transaction.completedAt,

        fromAccountNumber: transaction.fromAccountNumber,
        fromAccountName: senderName,
        toAccountNumber: transaction.toAccountNumber,
        toAccountName: recipientName || billerTxn?.biller?.name, // Fixed: use biller.name

        billerName: billerTxn?.biller?.name,
        billerType: billerTxn?.biller?.slug, // Fixed: use biller.slug as type
        externalReference: billerTxn?.externalTransactionId || transaction.t24Reference,

        fee: new Decimal(0), // Fees not yet implemented on fdhTransaction level
        memo: transaction.description
      };
    },
  },

  Mutation: {
    createTransfer: async (
      _: unknown,
      {
        input,
      }: {
        input: {
          type: TransferType;
          context: MobileUserContext;
          amount: string | number;
          currency?: string | null;
          description?: string | null;
          fromAccountNumber?: string | null;
          toAccountNumber?: string | null;
          bankCode?: string | null;
          bankName?: string | null;
          idempotencyKey?: string | null;
          verifiedToken: string;
        };
      },
      context: GraphQLContext
    ) => {
      // 0. Consume the single-use verifiedToken issued after OTP verification
      try {
        await OtpService.consumeVerifiedToken(input.verifiedToken, OtpPurpose.TRANSFER);
      } catch (e: any) {
        throw new GraphQLError(e.message, { extensions: { code: "OTP_REQUIRED" } });
      }

      // Idempotency Check
      if (input.idempotencyKey) {
        const cacheKey = `idempotency:transfer:${input.idempotencyKey}`;
        const cachedResult = await redis.get(cacheKey);

        if (cachedResult) {
          console.log(`[createTransfer] Idempotency hit for key: ${input.idempotencyKey}`);
          return JSON.parse(cachedResult);
        }
      }

      try {
        const result = await TransactionService.createTransfer(context.mobileUser!.id, input);
        
        const response = {
          success: result.success,
          transaction: result.transaction,
          message: result.message,
          errors: result.success ? [] : [result.message],
        };

        // Cache result for idempotency (24 hours)
        if (input.idempotencyKey) {
          const cacheKey = `idempotency:transfer:${input.idempotencyKey}`;
          await redis.set(cacheKey, JSON.stringify(response), "EX", 86400);
        }

        return response;
      } catch (error: any) {
        console.error("[createTransfer] Mutation error:", error);
        return {
          success: false,
          transaction: null,
          message: error.message || "Transfer failed",
          errors: [error.message || "Unknown error"],
        };
      }
    },

    reverseTransaction: async (
      _: any,
      { id, reason }: { id: string; reason: string },
      context: GraphQLContext
    ) => {
      const originalTransaction = await prisma.fdhTransaction.findUnique({
        where: { id },
      });

      if (!originalTransaction) return notFound("Transaction");
      if (originalTransaction.status !== TransactionStatus.COMPLETED) return badRequest("Only completed transactions can be reversed");
      if (originalTransaction.isReversal) return badRequest("Cannot reverse a reversal transaction");

      // Create reversal transaction (swap from/to)
      const reversalReference = `REVERSAL-${Date.now()}`;
      const reversalTransaction = await prisma.fdhTransaction.create({
        data: {
          type: originalTransaction.type,
          source: originalTransaction.source,
          reference: reversalReference,
          status: TransactionStatus.PENDING,
          amount: originalTransaction.amount,
          currency: originalTransaction.currency,
          description: `Reversal: ${reason}`,
          // Swap accounts
          fromAccountNumber: originalTransaction.toAccountNumber,
          toAccountNumber: originalTransaction.fromAccountNumber,
          isReversal: true,
          originalTxnId: originalTransaction.id,
          reversalReason: reason,
          maxRetries: 0,
        },
        include: {
          statusHistory: true,
        },
      });

      // Update original transaction status
      await prisma.fdhTransaction.update({
        where: { id },
        data: { status: TransactionStatus.REVERSED },
      });

      // Create status history for reversal
      await prisma.fdhTransactionStatusHistory.create({
        data: {
          transactionId: reversalTransaction.id,
          fromStatus: TransactionStatus.PENDING,
          toStatus: TransactionStatus.PENDING,
          reason: `Reversal created for transaction ${originalTransaction.reference}`,
        },
      });

      return {
        success: true,
        transaction: reversalTransaction,
        message: "Reversal transaction created",
        errors: [],
      };
    },
  },
};
