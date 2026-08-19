import { prisma } from "@/lib/db/prisma";
import { FundReservationService } from "@/lib/services/fund-reservation-service";
import { walletTransactionService } from "@/lib/services/wallet-transaction-service";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { getRegionCurrency } from "@/lib/config/region-config";
import { Prisma } from "@prisma/client";
import { checkTransactionTypeLimit } from "@/lib/services/transactions/transaction-type-limit-gate";

export interface ReserveFundsInput {
  sourceAccountNumber: string;
  amount: number;
  currency?: string;
  description?: string;
  suspenseAccount?: string;
  /** T24 transaction type override (e.g. "ACN2"). */
  transactionType?: string;
  /** T24 commission type override. */
  commissionType?: string;
  /** T24 commission code override. */
  commissionCode?: string;
}

export interface ReserveFundsResult {
  success: boolean;
  reference?: string;
  error?: string;
  isWalletSource: boolean;
  sourceAccountRecord?: Awaited<ReturnType<typeof prisma.mobileUserAccount.findFirst>>;
}

export interface ReleaseFundsInput {
  sourceAccountNumber: string;
  amount: number;
  reference: string;
  currency?: string;
  description?: string;
  suspenseAccount: string;
  isWalletSource: boolean;
  sourceAccountRecord?: Awaited<ReturnType<typeof prisma.mobileUserAccount.findFirst>>;
  /** T24 transaction type override (e.g. "ACN2"). */
  transactionType?: string;
  /** T24 commission type override. */
  commissionType?: string;
  /** T24 commission code override. */
  commissionCode?: string;
}

/**
 * Shared helper for biller endpoint fund reservation.
 *
 * Reserves funds from a source account (mobile banking or wallet) into the
 * supplied suspense account. Callers must later call releaseBillerFunds() to
 * reverse the hold, even on success, unless they intend to keep the funds in
 * suspense as part of a real payment settlement.
 */
export async function reserveBillerFunds(
  input: ReserveFundsInput
): Promise<ReserveFundsResult> {
  const {
    sourceAccountNumber,
    amount,
    currency,
    description = "Biller endpoint reservation",
    suspenseAccount,
  } = input;

  const sourceAccountRecord = await prisma.mobileUserAccount.findFirst({
    where: { accountNumber: sourceAccountNumber },
  });

  const isWalletSource = sourceAccountRecord?.context === "WALLET";

  if (!isWalletSource && sourceAccountRecord) {
    const typeLimitCheck = await checkTransactionTypeLimit({
      accountNumber: sourceAccountNumber,
      categoryId: sourceAccountRecord.categoryId,
      sourceAccountContext: sourceAccountRecord.context,
      isBillerOrAirtime: true,
      amount: new Prisma.Decimal(amount),
    });
    if (!typeLimitCheck.valid) {
      return {
        success: false,
        error: `${typeLimitCheck.reason}${typeLimitCheck.limit ? ` (limit: ${typeLimitCheck.limit})` : ""}`,
        isWalletSource,
      };
    }
  }

  const region = await ConfigurationService.getRegion();
  const regionCurrency = currency || getRegionCurrency(region);
  const targetSuspense = suspenseAccount?.trim()
    ? suspenseAccount.trim()
    : await ConfigurationService.getOutboundSuspenseAccount();

  if (isWalletSource) {
    if (!sourceAccountRecord) {
      return { success: false, error: "Source account not found", isWalletSource };
    }
    const prepareResult = await walletTransactionService.prepareWalletToBillerTransfer(
      sourceAccountRecord.mobileUserId,
      sourceAccountRecord.id,
      targetSuspense,
      amount,
      regionCurrency,
      description,
      sourceAccountNumber
    );
    return {
      success: prepareResult.success,
      reference: prepareResult.t24Reference,
      error: prepareResult.error,
      isWalletSource,
      sourceAccountRecord,
    };
  }

  const holdResult = await FundReservationService.holdFunds(
    amount,
    sourceAccountNumber,
    "",
    description,
    targetSuspense,
    { transactionType: input.transactionType, commissionType: input.commissionType, commissionCode: input.commissionCode }
  );

  return {
    success: holdResult.success,
    reference: holdResult.transactionReference,
    error: holdResult.error,
    isWalletSource,
    sourceAccountRecord,
  };
}

/**
 * Reverse a previous reserveBillerFunds() hold.
 */
export async function releaseBillerFunds(
  input: ReleaseFundsInput
): Promise<{ success: boolean; reference?: string; error?: string }> {
  const {
    sourceAccountNumber,
    amount,
    reference,
    currency,
    description = "Biller endpoint reservation release",
    suspenseAccount,
    isWalletSource,
    sourceAccountRecord,
  } = input;

  const region = await ConfigurationService.getRegion();
  const regionCurrency = currency || getRegionCurrency(region);

  if (isWalletSource) {
    if (!sourceAccountRecord) {
      return { success: false, error: "Cannot reverse wallet hold: source account record missing" };
    }
    try {
      const releaseResult = await walletTransactionService.releaseWalletToBillerTransfer(
        sourceAccountRecord.mobileUserId,
        sourceAccountRecord.id,
        suspenseAccount,
        amount,
        reference,
        description,
        regionCurrency
      );
      return { success: true, reference: releaseResult.t24Reference };
    } catch (error: any) {
      return { success: false, error: error.message || "Failed to release wallet funds" };
    }
  }

  const releaseResult = await FundReservationService.releaseFunds(
    amount,
    sourceAccountNumber,
    reference,
    description,
    suspenseAccount,
    { transactionType: input.transactionType, commissionType: input.commissionType, commissionCode: input.commissionCode }
  );

  return releaseResult;
}

/**
 * Resolve the effective suspense account for a biller endpoint.
 * Prefers the biller's configured suspense account, falling back to the
 * global outbound suspense account.
 */
export async function resolveBillerSuspenseAccount(billerId?: string | null): Promise<string> {
  if (!billerId) {
    return ConfigurationService.getOutboundSuspenseAccount();
  }
  const biller = await prisma.biller.findUnique({ where: { id: billerId } });
  if (biller?.suspenseAccount?.trim()) {
    return biller.suspenseAccount.trim();
  }
  return ConfigurationService.getOutboundSuspenseAccount();
}
