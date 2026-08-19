
import { ConfigurationService } from "./configuration-service";
import { getActiveCoreService } from "@/lib/services/core-banking";
import { TransferType } from "@prisma/client";

export class FundReservationService {
    /**
     * Holds funds by transferring them to the supplied suspense account.
     * Callers must explicitly pass the correct suspense account for their flow
     * (wallet suspense for wallet flows, biller suspense for biller flows, etc.).
     */
    static async holdFunds(
        amount: number,
        sourceAccount: string,
        _reference: string,
        _description: string,
        suspenseAccount: string,
        t24Config?: { transactionType?: string; commissionType?: string; commissionCode?: string }
    ): Promise<{ success: boolean; transactionReference?: string; error?: string }> {
        try {
            const trimmedSuspense = suspenseAccount.trim();
            if (!trimmedSuspense) {
                throw new Error("Suspense account is required");
            }

            const currency = await ConfigurationService.getDefaultCurrency();

            console.log(`[FundReservation] Transferring ${amount} from ${sourceAccount} to Suspense ${trimmedSuspense}`);

            const holdRef = _reference || `HOLD${Date.now()}`;
            const result = await (await getActiveCoreService()).transferFunds({
                fromAccount: sourceAccount,
                toAccount: trimmedSuspense,
                amount: amount.toFixed(2),
                currency,
                reference: holdRef,
                description: _description,
                transferType: TransferType.FDH_BANK,
                ...t24Config,
            });

            if (!result.success) {
                const msg = typeof result.message === 'object' ? JSON.stringify(result.message) : (result.message || "Transfer failed");
                throw new Error(msg);
            }

            return {
                success: true,
                transactionReference: result.coreReference || result.externalReference || `HOLD_${Date.now()}`
            };
        } catch (error: unknown) {
            console.error("Failed to hold funds", error);
            const message = error instanceof Error ? error.message : "Unknown error";
            return { success: false, error: message };
        }
    }

    /**
     * Releases funds by transferring them from the supplied suspense account to a destination.
     * Callers must pass the same suspense account used during holdFunds.
     */
    static async releaseFunds(
        amount: number,
        destinationAccount: string,
        _reference: string,
        _description: string,
        suspenseAccount: string,
        t24Config?: { transactionType?: string; commissionType?: string; commissionCode?: string }
    ): Promise<{ success: boolean; transactionReference?: string; error?: string }> {
        try {
            const trimmedSuspense = suspenseAccount.trim();
            if (!trimmedSuspense) {
                throw new Error("Suspense account is required");
            }

            const currency = await ConfigurationService.getDefaultCurrency();

            console.log(`[FundReservation] Releasing ${amount} from Suspense ${trimmedSuspense} to ${destinationAccount}`);

            const relRef = _reference || `REL${Date.now()}`;
            const result = await (await getActiveCoreService()).transferFunds({
                fromAccount: trimmedSuspense,
                toAccount: destinationAccount,
                amount: amount.toFixed(2),
                currency,
                reference: relRef,
                description: _description || "Fund Reservation Release",
                transferType: TransferType.FDH_BANK,
                ...t24Config,
            });

            if (!result.success) {
                const msg = typeof result.message === 'object' ? JSON.stringify(result.message) : (result.message || "Transfer failed");
                throw new Error(msg);
            }

            return {
                success: true,
                transactionReference: result.coreReference || result.externalReference || `REL_${Date.now()}`
            };
        } catch (error: unknown) {
            console.error("Failed to release funds", error);
            const message = error instanceof Error ? error.message : "Unknown error";
            return { success: false, error: message };
        }
    }
}
