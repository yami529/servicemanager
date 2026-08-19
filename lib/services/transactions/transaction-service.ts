import { prisma } from "@/lib/db/prisma";
import {
  MobileUserContext,
  TransactionSource,
  TransactionStatus,
  TransactionType,
  TransferType,
  Prisma,
} from "@prisma/client";

const { Decimal } = Prisma;
type Decimal = Prisma.Decimal;
import { getActiveCoreService } from "@/lib/services/core-banking";
import { walletTransactionService } from "@/lib/services/wallet-transaction-service";
import { accountEvents, AccountEvent } from "@/lib/events/account-events";
import { redis } from "@/lib/db/redis";
import { enqueueBalanceSync, enqueueBalanceSyncByAccount } from "@/lib/services/background/enqueue-balance-sync";
import { getRegionCurrency } from "@/lib/config/region-config";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { checkAccountCategoryLimits } from "@/lib/services/transactions/account-category-limits";
import { checkTransactionTypeLimit } from "@/lib/services/transactions/transaction-type-limit-gate";
import type { NormalizedMiniStatementTxn } from "@/lib/services/mini-statement-normalizer";

export interface CreateTransferInput {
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
}

export class TransactionService {
  /**
   * Resolve recipient name for an account number
   */
  static async resolveRecipientName(
    accountNumber: string,
    transferType: TransferType,
    loaders?: any
  ): Promise<string | null> {
    if (
      (transferType === TransferType.FDH_BANK ||
        transferType === TransferType.FDH_WALLET ||
        transferType === TransferType.SELF) &&
      accountNumber
    ) {
      try {
        // Use DataLoader if provided (for batching in resolvers)
        const account = loaders 
          ? await loaders.accountByNumber.load(accountNumber)
          : await prisma.mobileUserAccount.findFirst({
              where: { accountNumber },
              include: { mobileUser: { include: { profile: true } } },
            });

        if (account) {
          const mobileUser = (account as any).mobileUser;
          const firstName = mobileUser?.profile?.firstName || "";
          const lastName = mobileUser?.profile?.lastName || "";
          const profileName = `${firstName} ${lastName}`.trim();

          return profileName || account.holderName || null;
        }
      } catch (e) {
        console.error("[TransactionService] Failed to resolve recipient name", e);
      }
    }
    return null;
  }

  /**
   * Get all account numbers belonging to a mobile user.
   */
  static async getUserAccountNumbers(mobileUserId: number): Promise<string[]> {
    const accounts = await prisma.mobileUserAccount.findMany({
      where: { mobileUserId },
      select: { accountNumber: true },
    });
    return accounts.map((a: any) => a.accountNumber);
  }

  /**
   * Handle account-to-account and account-to-external transfers
   */
  static async createTransfer(userId: number, input: CreateTransferInput) {
    const amount = new Decimal(input.amount);
    const region = await ConfigurationService.getRegion();
    const currency = input.currency || getRegionCurrency(region);
    const description = input.description || "Transfer";
    const fromAccountNumber = (input.fromAccountNumber || "").trim();
    const toAccountNumber = (input.toAccountNumber || "").trim();
    const reference = `TFR${Date.now()}`;

    // 1. Validate Input
    if (amount.lte(0)) throw new Error("Amount must be greater than zero");
    if (!fromAccountNumber) throw new Error("Source account number is required");
    if (!toAccountNumber) throw new Error("Destination account number is required");
    if (fromAccountNumber === toAccountNumber) throw new Error("Cannot transfer to the same account");

    // 2. Look up source account
    const fromAccount = await prisma.mobileUserAccount.findFirst({
      where: {
        accountNumber: fromAccountNumber,
        mobileUserId: userId,
        context: input.context,
      },
    });

    if (!fromAccount) throw new Error("Source account not found or access denied");
    if (!fromAccount.isActive) throw new Error("Source account is not active");
    if (fromAccount.frozen) throw new Error("Source account is frozen");
    if (fromAccount.locked) throw new Error("Source account is locked");
    if (fromAccount.blocked) throw new Error("Source account is blocked");

    // 3. Handle Wallet Destinations (Account -> Wallet)
    if (input.type === TransferType.FDH_WALLET || input.type === TransferType.SELF) {
      const destinationAccount = await prisma.mobileUserAccount.findFirst({
        where: {
          accountNumber: toAccountNumber,
          context: input.context,
          isActive: true,
        },
      });

      const isExplicitWallet = input.type === TransferType.FDH_WALLET;
      
      // If destination is a wallet or explicitly stated as wallet
      if (isExplicitWallet || !destinationAccount) {
        console.log(`[TransactionService] Routing as Account -> Wallet Transfer`);
        const result = await walletTransactionService.processAccountToWalletTransfer(
          userId,
          fromAccount.id,
          input.amount,
          toAccountNumber,
          currency,
          description
        );

        if (!result.success) throw new Error(result.error);
        
        return {
          success: true,
          transaction: result.transaction,
          message: isExplicitWallet ? "Transfer to wallet successful" : "Wallet top-up successful",
        };
      }

      if (input.type === TransferType.SELF && destinationAccount.mobileUserId !== userId) {
        throw new Error("SELF transfer destination must belong to the same user");
      }
    }

    // 4. Handle Wallet Sources (Wallet -> Account or Wallet -> Wallet)
    if (fromAccount.context === MobileUserContext.WALLET) {
      console.log(`[TransactionService] Routing as Wallet Source Transfer`);
      
      const destinationAccount = await prisma.mobileUserAccount.findFirst({
        where: {
          accountNumber: toAccountNumber,
          context: input.context,
          isActive: true,
        },
      });

      let result;
      if (destinationAccount && destinationAccount.context === MobileUserContext.WALLET) {
        result = await walletTransactionService.processWalletToWalletTransfer(
          userId,
          fromAccount.id,
          input.amount,
          toAccountNumber,
          currency,
          description
        );
      } else {
        result = await walletTransactionService.processWalletToAccountTransfer(
          userId,
          fromAccount.id,
          input.amount,
          toAccountNumber,
          undefined,
          currency,
          description,
          input.type
        );
      }

      if (!result?.success) throw new Error(result?.error || "Wallet transaction failed");
      
      return {
        success: true,
        transaction: result.transaction,
        message: result.message,
      };
    }

    // 5. Normal Bank Transfer (Sync via T24)
    const categoryCheck = await checkAccountCategoryLimits(
      fromAccount.accountNumber,
      fromAccount.categoryId,
      amount
    );
    if (!categoryCheck.valid) {
      throw new Error(
        `${categoryCheck.reason}${categoryCheck.limit ? ` (limit: ${categoryCheck.limit})` : ""}`
      );
    }

    const typeLimitCheck = await checkTransactionTypeLimit({
      accountNumber: fromAccount.accountNumber,
      categoryId: fromAccount.categoryId,
      sourceAccountContext: fromAccount.context,
      transferType: input.type,
      amount,
    });
    if (!typeLimitCheck.valid) {
      throw new Error(
        `${typeLimitCheck.reason}${typeLimitCheck.limit ? ` (limit: ${typeLimitCheck.limit})` : ""}`
      );
    }

    console.log(`[TransactionService] Executing ${input.type} bank transfer via T24`);

    const t24RequestBody = {
      fromAccount: fromAccount.accountNumber,
      toAccount: toAccountNumber,
      amount: amount.toString(),
      currency,
      reference,
      description,
      transferType: input.type,
    };

    const t24Response = await (await getActiveCoreService()).transferFunds(t24RequestBody);

    if (t24Response.success) {
      const ftReference = t24Response.coreReference || `CB-${Date.now()}`;

      const transaction = await prisma.fdhTransaction.create({
        data: {
          type: TransactionType.TRANSFER,
          source: input.context === MobileUserContext.WALLET ? TransactionSource.WALLET : TransactionSource.MOBILE_BANKING,
          reference: ftReference,
          status: TransactionStatus.COMPLETED,
          transferType: input.type,
          transferContext: input.context,
          amount,
          currency,
          description,
          fromAccountNumber: fromAccount.accountNumber,
          toAccountNumber,
          toBankCode: input.bankCode || null,
          toBankName: input.bankName || null,
          initiatedByUserId: userId,
          t24Reference: t24Response.coreReference,
          t24Response: t24Response as any,
          t24RequestBody: t24RequestBody as any,
          completedAt: new Date(),
        },
        include: { initiatedBy: true, statusHistory: true },
      });

      await prisma.fdhTransactionStatusHistory.create({
        data: {
          transactionId: transaction.id,
          fromStatus: TransactionStatus.PENDING,
          toStatus: TransactionStatus.COMPLETED,
          reason: "Transfer completed successfully (synchronous)",
        },
      });

      accountEvents.emit(AccountEvent.TRANSACTION_COMPLETED, {
        userId,
        transactionId: transaction.id,
        accountNumber: fromAccount.accountNumber,
        toAccountNumber,
        metadata: {
          amount: amount.toString(),
          currency,
          type: "DEBIT",
          description,
          newBalance: fromAccount.availableBalance
            ? new Decimal(fromAccount.availableBalance).minus(amount).toString()
            : undefined,
          newBalanceCurrency: currency,
        },
      });

      // Directly enqueue balance sync (bypasses event bus cross-context issues in Next.js)
      await enqueueBalanceSync(fromAccount.accountNumber, userId, "Sender");

      if (toAccountNumber) {
        await enqueueBalanceSyncByAccount(toAccountNumber, "Receiver");
      }

      return {
        success: true,
        transaction,
        message: "Transfer completed successfully",
      };
    } else {
      const formattedError = t24Response.message;
      const errorCode = t24Response.errorCode;
      console.error(`[TransactionService] Transfer failed for ${input.fromAccountNumber}: [${errorCode}] ${formattedError}`);
      const tempReference = `FAILED-${Date.now()}`;

      const transaction = await prisma.fdhTransaction.create({
        data: {
          type: TransactionType.TRANSFER,
          source: input.context === MobileUserContext.WALLET ? TransactionSource.WALLET : TransactionSource.MOBILE_BANKING,
          reference: tempReference,
          status: TransactionStatus.FAILED_PERMANENT,
          transferType: input.type,
          transferContext: input.context,
          amount,
          currency,
          description,
          fromAccountNumber: fromAccount.accountNumber,
          toAccountNumber,
          errorMessage: formattedError,
          errorCode: errorCode,
          t24Response: t24Response as any,
          t24RequestBody: t24RequestBody as any,
          initiatedByUserId: userId,
        },
        include: { initiatedBy: true, statusHistory: true },
      });

      await prisma.fdhTransactionStatusHistory.create({
        data: {
          transactionId: transaction.id,
          fromStatus: TransactionStatus.PENDING,
          toStatus: TransactionStatus.FAILED_PERMANENT,
          reason: `Transfer failed: ${formattedError}`,
        },
      });

      accountEvents.emit(AccountEvent.TRANSACTION_FAILED, {
        userId,
        transactionId: transaction.id,
        accountNumber: fromAccount.accountNumber,
        toAccountNumber,
        metadata: {
          amount: amount.toString(),
          currency,
          errorCode: errorCode || "UNKNOWN",
          failureReason: formattedError,
        },
      });

      return {
        success: false,
        transaction,
        message: formattedError,
        errorCode,
      };
    }
  }

  /**
   * Fire-and-forget sync of IRIS/T24 mini-statement transactions into fdhTransaction.
   * This lets proofOfPayment find them locally without an extra core-banking call.
   */
  static async syncMiniStatementTransactions(
    accountNumber: string,
    transactions: NormalizedMiniStatementTxn[]
  ): Promise<void> {
    if (!transactions.length) return;

    const region = await ConfigurationService.getRegion();
    const regionCurrency = getRegionCurrency(region);

    const cleanDecimal = (value: string | number | undefined): string => {
      if (value === undefined || value === null) return "0";
      const cleaned = String(value).replace(/,/g, "").trim();
      if (cleaned === "" || isNaN(Number(cleaned))) return "0";
      return cleaned;
    };

    for (const tx of transactions) {
      if (!tx.reference) continue;

      const type = tx.debitAmount
        ? TransactionType.DEBIT
        : tx.creditAmount
        ? TransactionType.CREDIT
        : TransactionType.CREDIT;

      try {
        await prisma.fdhTransaction.upsert({
          where: { reference: tx.reference },
          update: {},
          create: {
            reference: tx.reference,
            type,
            source: TransactionSource.API,
            status: TransactionStatus.COMPLETED,
            amount: new Decimal(cleanDecimal(tx.amount)),
            currency: tx.currency || regionCurrency,
            description: tx.description || tx.narrative || "",
            fromAccountNumber: accountNumber,
            t24Reference: tx.reference,
            completedAt: tx.transactionDate ? new Date(tx.transactionDate) : new Date(),
          },
        });
      } catch (error) {
        console.error(`[TransactionService] Failed to sync mini-statement transaction ${tx.reference}:`, error);
      }
    }
  }
}
