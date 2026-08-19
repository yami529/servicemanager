import { Prisma } from "@prisma/client";
import { WalletTierService } from "@/lib/services/wallet-tiers";
import {
  getDailyTransactionSummary,
  getMonthlyTransactionSummary,
} from "@/lib/services/wallet-tiers/transactions";

const { Decimal } = Prisma;
type Decimal = Prisma.Decimal;

function formatLimitError(reason: string | undefined, limit: string | undefined): string {
  return `${reason ?? "limit exceeded"}${limit ? ` (limit: ${limit})` : ""}`;
}

/**
 * Throws if debiting `amount` from a wallet would violate the owning user's
 * wallet tier: the per-transaction min/max, the daily/monthly spend limit
 * (outgoing transfers only), or the resulting balance floor/ceiling.
 *
 * Call this before actually moving funds out of the wallet.
 */
export async function assertWalletDebitAllowed(
  mobileUserId: number,
  amount: Decimal,
  availableBalance: Decimal
): Promise<void> {
  const [daily, monthly] = await Promise.all([
    getDailyTransactionSummary(mobileUserId),
    getMonthlyTransactionSummary(mobileUserId),
  ]);

  const txnCheck = await WalletTierService.checkTransactionLimits(
    mobileUserId,
    amount,
    daily.total,
    monthly.total
  );
  if (!txnCheck.valid) {
    throw new Error(`Wallet transaction limit exceeded: ${formatLimitError(txnCheck.reason, txnCheck.limit)}`);
  }

  const newBalance = availableBalance.minus(amount);
  const balanceCheck = await WalletTierService.checkBalanceLimits(mobileUserId, newBalance);
  if (!balanceCheck.valid) {
    throw new Error(`Wallet balance limit exceeded: ${formatLimitError(balanceCheck.reason, balanceCheck.limit)}`);
  }
}

/**
 * Throws if crediting `amount` into a wallet would push its balance above
 * the owning user's wallet tier maximum. Credits (top-ups, incoming
 * transfers) don't count against the daily/monthly spend limit.
 */
export async function assertWalletCreditAllowed(
  mobileUserId: number,
  amount: Decimal,
  availableBalance: Decimal
): Promise<void> {
  const newBalance = availableBalance.plus(amount);
  const balanceCheck = await WalletTierService.checkBalanceLimits(mobileUserId, newBalance);
  if (!balanceCheck.valid) {
    throw new Error(`Wallet balance limit exceeded: ${formatLimitError(balanceCheck.reason, balanceCheck.limit)}`);
  }
}
