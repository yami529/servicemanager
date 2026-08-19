import { TransactionStatus, TransactionType, TransactionSource, MobileUserContext, TransferType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";

const { Decimal } = Prisma;
type Decimal = Prisma.Decimal;
import { ConfigurationService } from "@/lib/services/configuration-service";
import { getActiveCoreService } from "@/lib/services/core-banking";
import { generateTransactionReference } from "@/lib/utils/reference-generator";
import { accountEvents, AccountEvent } from "@/lib/events/account-events";
import { enqueueBalanceSync } from "@/lib/services/background/enqueue-balance-sync";
import { getRegionCurrency } from "@/lib/config/region-config";
import { assertWalletDebitAllowed, assertWalletCreditAllowed } from "@/lib/services/wallet-tiers/enforcement";
import { checkTransactionTypeLimit } from "@/lib/services/transactions/transaction-type-limit-gate";

export class WalletTransactionService {
    /**
     * Credit a wallet account balance.
     * Used when money arrives into the wallet ecosystem.
     */
    private async creditWalletAccount(
        walletAccountId: number,
        amount: Decimal,
        reference: string,
        reason: string
    ) {
        console.log(`[WalletTx] Crediting wallet ${walletAccountId} by ${amount} (ref: ${reference}, reason: ${reason})`);
        return prisma.mobileUserAccount.update({
            where: { id: walletAccountId },
            data: {
                balance: { increment: amount },
                availableBalance: { increment: amount },
                lastTransactionDate: new Date(),
            },
        });
    }

    /**
     * Debit a wallet account balance.
     * Throws if the account is not a wallet or has insufficient funds.
     */
    private async debitWalletAccount(
        walletAccountId: number,
        amount: Decimal,
        reference: string,
        reason: string
    ) {
        const walletAccount = await prisma.mobileUserAccount.findUnique({
            where: { id: walletAccountId },
        });

        if (!walletAccount || walletAccount.context !== MobileUserContext.WALLET) {
            throw new Error("Invalid source wallet");
        }

        const availableBalance = new Decimal(walletAccount.availableBalance ?? 0);

        await assertWalletDebitAllowed(walletAccount.mobileUserId, amount, availableBalance);

        if (availableBalance.lessThan(amount)) {
            throw new Error("Insufficient wallet balance");
        }

        console.log(`[WalletTx] Debiting wallet ${walletAccountId} by ${amount} (ref: ${reference}, reason: ${reason})`);
        const updated = await prisma.mobileUserAccount.update({
            where: { id: walletAccountId },
            data: {
                balance: { decrement: amount },
                availableBalance: { decrement: amount },
                lastTransactionDate: new Date(),
            },
        });

        return { walletAccount, updated };
    }

    /**
     * Process a transfer from a Mobile Banking (T24) account into a Wallet.
     * 1. Move funds from the user's bank account to the wallet suspense account (T24).
     * 2. Credit the destination wallet balance.
     */
    async processAccountToWalletTransfer(
        mobileUserId: number,
        fromAccountId: number,
        amount: number | string,
        toAccountNumber?: string,
        currency: string = getRegionCurrency("malawi"),
        description: string = "Wallet Top-up"
    ) {
        const amountDecimal = new Decimal(amount);

        // 1. Get source bank account
        const fromAccount = await prisma.mobileUserAccount.findUnique({
            where: { id: fromAccountId },
        });

        if (!fromAccount || fromAccount.mobileUserId !== mobileUserId) {
            throw new Error("Invalid source account");
        }

        // 2. Identify target wallet user & account
        let targetWalletUser;
        if (toAccountNumber) {
            targetWalletUser = await prisma.mobileUser.findFirst({
                where: { phoneNumber: toAccountNumber },
                include: {
                    accounts: { where: { context: MobileUserContext.WALLET } },
                    profile: true,
                },
            });
            if (!targetWalletUser) {
                throw new Error(`Target wallet recipient not found: ${toAccountNumber}`);
            }
        } else {
            targetWalletUser = await prisma.mobileUser.findUnique({
                where: { id: mobileUserId },
                include: {
                    accounts: { where: { context: MobileUserContext.WALLET } },
                    profile: true,
                },
            });
        }

        if (!targetWalletUser) {
            throw new Error("Target user not found");
        }

        let walletAccount = targetWalletUser.accounts[0];
        if (!walletAccount) {
            walletAccount = await prisma.mobileUserAccount.create({
                data: {
                    mobileUserId: targetWalletUser.id,
                    context: MobileUserContext.WALLET,
                    accountNumber: targetWalletUser.phoneNumber || "WALLET-" + targetWalletUser.id,
                    accountName: "Wallet Account",
                    currency,
                    balance: 0,
                    availableBalance: 0,
                    isActive: true,
                },
            });
        }

        // Check the tier's balance ceiling before moving any real funds - a
        // rejected top-up shouldn't require reversing a completed T24 leg.
        try {
            await assertWalletCreditAllowed(
                targetWalletUser.id,
                amountDecimal,
                new Decimal(walletAccount.availableBalance ?? 0)
            );
        } catch (error: any) {
            return { success: false, error: error.message };
        }

        const typeLimitCheck = await checkTransactionTypeLimit({
            accountNumber: fromAccount.accountNumber,
            categoryId: fromAccount.categoryId,
            sourceAccountContext: fromAccount.context,
            transferType: targetWalletUser.id === mobileUserId ? TransferType.SELF : TransferType.FDH_WALLET,
            amount: amountDecimal,
        });
        if (!typeLimitCheck.valid) {
            return { success: false, error: `${typeLimitCheck.reason}${typeLimitCheck.limit ? ` (limit: ${typeLimitCheck.limit})` : ""}` };
        }

        const walletSuspense = await ConfigurationService.getWalletSuspenseAccount();
        const actualTransferType = targetWalletUser.id === mobileUserId ? TransferType.SELF : TransferType.FDH_WALLET;
        const reference = generateTransactionReference();

        const transaction = await prisma.fdhTransaction.create({
            data: {
                type: TransactionType.TRANSFER,
                source: TransactionSource.MOBILE_BANKING,
                reference,
                status: TransactionStatus.PROCESSING,
                amount: amountDecimal,
                currency,
                description,
                fromAccountNumber: fromAccount.accountNumber,
                toAccountNumber: walletAccount.accountNumber,
                initiatedByUserId: mobileUserId,
                transferType: actualTransferType,
                transferContext: MobileUserContext.WALLET,
            },
        });

        const recipientName = `${targetWalletUser.profile?.firstName || ''} ${targetWalletUser.profile?.lastName || ''}`.trim()
            || walletAccount.holderName
            || walletAccount.accountName
            || walletAccount.accountNumber;

        try {
            // 3. Move funds from the user's bank account to the wallet suspense account
            console.log(`[WalletTx] Moving funds ${fromAccount.accountNumber} -> ${walletSuspense}`);
            const movementResult = await (await getActiveCoreService()).transferFunds({
                fromAccount: fromAccount.accountNumber,
                toAccount: walletSuspense,
                amount: amount.toString(),
                currency,
                reference: `WAL-${reference}`,
                description: `Wallet Dep: ${reference}`,
                transferType: actualTransferType,
            });

            if (!movementResult.success) {
                throw new Error(movementResult.message);
            }

            const t24Reference = movementResult.coreReference || reference;

            // 4. Credit the destination wallet balance
            await this.creditWalletAccount(walletAccount.id, amountDecimal, reference, "Wallet top-up");

            const completedTransaction = await prisma.fdhTransaction.update({
                where: { id: transaction.id },
                data: {
                    reference: t24Reference,
                    status: TransactionStatus.COMPLETED,
                    t24Reference: movementResult.coreReference,
                    t24Response: movementResult as any,
                    completedAt: new Date(),
                },
                include: { initiatedBy: true, statusHistory: true },
            });

            await prisma.fdhTransactionStatusHistory.create({
                data: {
                    transactionId: transaction.id,
                    fromStatus: TransactionStatus.PROCESSING,
                    toStatus: TransactionStatus.COMPLETED,
                    reason: "Transfer completed successfully",
                },
            });

            // Emit debit event for the sender's bank account
            accountEvents.emit(AccountEvent.TRANSACTION_COMPLETED, {
                userId: mobileUserId,
                transactionId: completedTransaction.id,
                accountNumber: fromAccount.accountNumber,
                metadata: {
                    amount: amountDecimal.toString(),
                    currency,
                    type: "DEBIT",
                    description,
                    newBalance: fromAccount.availableBalance
                        ? new Decimal(fromAccount.availableBalance).minus(amountDecimal).toString()
                        : undefined,
                    newBalanceCurrency: currency,
                },
            });

            // Emit credit event for the destination wallet
            accountEvents.emit(AccountEvent.TRANSACTION_COMPLETED, {
                userId: targetWalletUser.id,
                transactionId: completedTransaction.id,
                accountNumber: walletAccount.accountNumber,
                metadata: {
                    amount: amountDecimal.toString(),
                    currency,
                    type: "CREDIT",
                    description,
                },
            });

            await enqueueBalanceSync(fromAccount.accountNumber, mobileUserId, "AccountToWallet");

            return { success: true, transaction: completedTransaction, recipientName };
        } catch (error: any) {
            console.error("[WalletTx] Account-to-wallet transaction failed", error);

            await prisma.fdhTransaction.update({
                where: { id: transaction.id },
                data: {
                    status: TransactionStatus.FAILED,
                    errorMessage: error.message,
                    errorCode: "WALLET_PROCESS_ERROR",
                },
            });

            await prisma.fdhTransactionStatusHistory.create({
                data: {
                    transactionId: transaction.id,
                    fromStatus: TransactionStatus.PROCESSING,
                    toStatus: TransactionStatus.FAILED,
                    reason: error.message,
                },
            });

            return { success: false, error: error.message };
        }
    }

    /**
     * Process a transfer from a Wallet to a bank account (or other external account).
     * 1. Debit the source wallet balance.
     * 2. Move funds from the wallet suspense account to the destination account.
     * 3. Re-credit the wallet if the T24 leg fails.
     */
    async processWalletToAccountTransfer(
        mobileUserId: number,
        fromWalletId: number,
        amount: number | string,
        toAccountNumber: string,
        toAccountName?: string,
        currency: string = getRegionCurrency("malawi"),
        description: string = "Wallet Payment",
        transferType: TransferType = TransferType.FDH_BANK
    ) {
        const amountDecimal = new Decimal(amount);
        const reference = generateTransactionReference();

        let walletAccount;
        try {
            ({ walletAccount } = await this.debitWalletAccount(fromWalletId, amountDecimal, reference, description));
        } catch (error: any) {
            return { success: false, error: error.message };
        }

        const walletSuspense = await ConfigurationService.getWalletSuspenseAccount();

        const transaction = await prisma.fdhTransaction.create({
            data: {
                type: TransactionType.TRANSFER,
                source: TransactionSource.WALLET,
                reference,
                status: TransactionStatus.PROCESSING,
                amount: amountDecimal,
                currency,
                description,
                fromAccountNumber: walletAccount.accountNumber,
                toAccountNumber,
                initiatedByUserId: mobileUserId,
                transferType,
                transferContext: MobileUserContext.MOBILE_BANKING,
            },
        });

        try {
            console.log(`[WalletTx] Moving funds ${walletSuspense} -> ${toAccountNumber}`);
            const movementResult = await (await getActiveCoreService()).transferFunds({
                fromAccount: walletSuspense,
                toAccount: toAccountNumber,
                amount: amount.toString(),
                currency,
                reference: `PAY-${reference}`,
                description: `Wallet Pmt: ${reference}`,
                transferType,
            });

            if (!movementResult.success) {
                throw new Error(movementResult.message || "T24 transfer failed");
            }

            const t24Reference = movementResult.coreReference || reference;

            const completedTransaction = await prisma.fdhTransaction.update({
                where: { id: transaction.id },
                data: {
                    reference: t24Reference,
                    status: TransactionStatus.COMPLETED,
                    t24Reference: movementResult.coreReference,
                    t24Response: movementResult as any,
                    completedAt: new Date(),
                },
                include: { initiatedBy: true, statusHistory: true },
            });

            await prisma.fdhTransactionStatusHistory.create({
                data: {
                    transactionId: transaction.id,
                    fromStatus: TransactionStatus.PROCESSING,
                    toStatus: TransactionStatus.COMPLETED,
                    reason: "Transfer completed successfully",
                },
            });

            accountEvents.emit(AccountEvent.TRANSACTION_COMPLETED, {
                userId: mobileUserId,
                transactionId: completedTransaction.id,
                accountNumber: walletAccount.accountNumber,
                metadata: {
                    amount: amountDecimal.toString(),
                    currency,
                    type: "DEBIT",
                    description,
                    newBalance: new Decimal(walletAccount.availableBalance ?? 0).minus(amountDecimal).toString(),
                    newBalanceCurrency: currency,
                },
            });

            await enqueueBalanceSync(toAccountNumber, mobileUserId, "WalletToAccount");

            return { success: true, transaction: completedTransaction, message: "Transfer successful" };
        } catch (error: any) {
            console.error("[WalletTx] Wallet-to-account transaction failed", error);

            // Re-credit the wallet since the T24 leg failed
            await this.creditWalletAccount(fromWalletId, amountDecimal, `REV-${reference}`, "Refund failed wallet-to-account transfer");

            await prisma.fdhTransaction.update({
                where: { id: transaction.id },
                data: {
                    status: TransactionStatus.FAILED,
                    errorMessage: error.message,
                    errorCode: "WALLET_PROCESS_ERROR",
                },
            });

            await prisma.fdhTransactionStatusHistory.create({
                data: {
                    transactionId: transaction.id,
                    fromStatus: TransactionStatus.PROCESSING,
                    toStatus: TransactionStatus.FAILED,
                    reason: error.message,
                },
            });

            return { success: false, error: error.message };
        }
    }

    /**
     * Prepare a wallet-to-biller transfer.
     * 1. Debit the source wallet balance.
     * 2. Move funds from the wallet suspense account to the biller suspense account.
     * 3. Create the FdhTransaction record and return it to the caller.
     *
     * The caller is responsible for invoking the biller/MNO API and then updating
     * the transaction status. If the API fails, the caller should invoke
     * `releaseWalletToBillerTransfer(...)` to reverse the wallet debit.
     */
    async prepareWalletToBillerTransfer(
        mobileUserId: number,
        fromWalletId: number,
        billerSuspenseAccount: string,
        amount: number | string,
        currency: string = getRegionCurrency("malawi"),
        description: string = "Wallet Biller Payment",
        billerAccountNumber?: string
    ) {
        const amountDecimal = new Decimal(amount);
        const reference = generateTransactionReference();

        let walletAccount;
        try {
            ({ walletAccount } = await this.debitWalletAccount(fromWalletId, amountDecimal, reference, description));
        } catch (error: any) {
            return { success: false, error: error.message };
        }

        const walletSuspense = await ConfigurationService.getWalletSuspenseAccount();

        try {
            console.log(`[WalletTx] Moving funds ${walletSuspense} -> ${billerSuspenseAccount}`);
            const movementResult = await (await getActiveCoreService()).transferFunds({
                fromAccount: walletSuspense,
                toAccount: billerSuspenseAccount,
                amount: amount.toString(),
                currency,
                reference: `BIL-${reference}`,
                description: `Wallet Biller: ${description}`,
                transferType: TransferType.FDH_BANK,
            });

            if (!movementResult.success) {
                throw new Error(movementResult.message || "Biller suspense transfer failed");
            }

            const t24Reference = movementResult.coreReference || reference;

            const transaction = await prisma.fdhTransaction.create({
                data: {
                    type: TransactionType.BILL_PAYMENT,
                    source: TransactionSource.WALLET,
                    reference: t24Reference,
                    status: TransactionStatus.PENDING,
                    amount: amountDecimal,
                    currency,
                    description,
                    fromAccountNumber: walletAccount.accountNumber,
                    toAccountNumber: billerAccountNumber || billerSuspenseAccount,
                    initiatedByUserId: mobileUserId,
                    transferType: TransferType.FDH_BANK,
                    transferContext: MobileUserContext.WALLET,
                    t24Reference: movementResult.coreReference,
                    t24Response: movementResult as any,
                },
            });

            await prisma.fdhTransactionStatusHistory.create({
                data: {
                    transactionId: transaction.id,
                    fromStatus: TransactionStatus.PENDING,
                    toStatus: TransactionStatus.PENDING,
                    reason: "Funds moved from wallet suspense to biller suspense",
                },
            });

            accountEvents.emit(AccountEvent.TRANSACTION_COMPLETED, {
                userId: mobileUserId,
                transactionId: transaction.id,
                accountNumber: walletAccount.accountNumber,
                metadata: {
                    amount: amountDecimal.toString(),
                    currency,
                    type: "DEBIT",
                    description,
                    newBalance: new Decimal(walletAccount.availableBalance ?? 0).minus(amountDecimal).toString(),
                    newBalanceCurrency: currency,
                },
            });

            return { success: true, transaction, walletAccount, reference, t24Reference };
        } catch (error: any) {
            console.error("[WalletTx] Wallet-to-biller preparation failed", error);

            // Re-credit the wallet because we could not move funds to the biller suspense
            await this.creditWalletAccount(fromWalletId, amountDecimal, `REV-${reference}`, "Refund failed biller suspense transfer");
            return { success: false, error: error.message || "Failed to prepare wallet-to-biller transfer" };
        }
    }

    /**
     * Reverse a wallet-to-biller transfer when the downstream biller/MNO API fails.
     * Moves funds back from the biller suspense account to the wallet suspense account
     * and re-credits the wallet.
     */
    async releaseWalletToBillerTransfer(
        mobileUserId: number,
        walletAccountId: number,
        billerSuspenseAccount: string,
        amount: number | string,
        reference: string,
        reason: string,
        currency: string = getRegionCurrency("malawi")
    ) {
        const amountDecimal = new Decimal(amount);
        const walletSuspense = await ConfigurationService.getWalletSuspenseAccount();

        try {
            console.log(`[WalletTx] Reversing funds ${billerSuspenseAccount} -> ${walletSuspense}`);
            const movementResult = await (await getActiveCoreService()).transferFunds({
                fromAccount: billerSuspenseAccount,
                toAccount: walletSuspense,
                amount: amount.toString(),
                currency,
                reference: `REV-${reference}`,
                description: `Biller reversal: ${reason}`,
                transferType: TransferType.FDH_BANK,
            });

            if (!movementResult.success) {
                throw new Error(movementResult.message || "Biller reversal transfer failed");
            }

            await this.creditWalletAccount(walletAccountId, amountDecimal, reference, reason);

            return { success: true, t24Reference: movementResult.coreReference || reference };
        } catch (error: any) {
            console.error("[WalletTx] Wallet-to-biller reversal failed", error);
            throw error;
        }
    }

    /**
     * Process a transfer from Wallet to Wallet (internal).
     * Purely local settlement handled by the stored procedure.
     */
    async processWalletToWalletTransfer(
        mobileUserId: number,
        fromWalletId: number,
        amount: number | string,
        toWalletAccountNumber: string,
        currency: string = getRegionCurrency("malawi"),
        description: string = "Wallet Transfer"
    ) {
        try {
            const amountDecimal = new Decimal(amount);

            const fromWallet = await prisma.mobileUserAccount.findUnique({ where: { id: fromWalletId } });
            if (!fromWallet || fromWallet.context !== MobileUserContext.WALLET) {
                throw new Error("Invalid source wallet");
            }
            const fromAvailableBalance = new Decimal(fromWallet.availableBalance ?? 0);
            if (fromAvailableBalance.lessThan(amountDecimal)) {
                throw new Error("Insufficient wallet balance");
            }
            await assertWalletDebitAllowed(fromWallet.mobileUserId, amountDecimal, fromAvailableBalance);

            console.log(`[WalletTx] Executing atomic internal transfer via stored procedure`);

            const reference = generateTransactionReference();

            await prisma.$executeRaw`
                CALL proc_wallet_transfer(
                    ${mobileUserId},
                    ${fromWalletId.toString()},
                    ${amountDecimal},
                    ${toWalletAccountNumber},
                    ${currency},
                    ${reference},
                    ${description},
                    ${TransferType.FDH_WALLET}
                )
            `;

            const completedTransaction = await prisma.fdhTransaction.findUnique({
                where: { reference },
                include: { initiatedBy: true, statusHistory: true },
            });

            if (!completedTransaction) {
                throw new Error("Transaction record not found after procedure execution");
            }

            const senderAccount = await prisma.mobileUserAccount.findUnique({ where: { id: fromWalletId } });
            const receiverAccount = await prisma.mobileUserAccount.findFirst({
                where: { accountNumber: toWalletAccountNumber, context: MobileUserContext.WALLET },
            });

            accountEvents.emit(AccountEvent.TRANSACTION_COMPLETED, {
                userId: mobileUserId,
                transactionId: completedTransaction.id,
                accountNumber: completedTransaction.fromAccountNumber!,
                metadata: {
                    amount: amountDecimal.toString(),
                    currency,
                    type: "DEBIT",
                    description,
                    newBalance: senderAccount?.availableBalance?.toString(),
                    newBalanceCurrency: currency,
                },
            });

            if (receiverAccount && receiverAccount.mobileUserId !== mobileUserId) {
                accountEvents.emit(AccountEvent.TRANSACTION_COMPLETED, {
                    userId: receiverAccount.mobileUserId,
                    transactionId: completedTransaction.id,
                    accountNumber: toWalletAccountNumber,
                    metadata: {
                        amount: amountDecimal.toString(),
                        currency,
                        type: "CREDIT",
                        description,
                        newBalance: receiverAccount.availableBalance?.toString(),
                        newBalanceCurrency: currency,
                    },
                });
            }

            return { success: true, transaction: completedTransaction, message: "Transfer successful" };
        } catch (error: any) {
            console.error("[WalletTx] Internal Transfer via SP failed", error);
            return { success: false, error: error.message };
        }
    }

}

export const walletTransactionService = new WalletTransactionService();
