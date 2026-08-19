import { prisma } from '@/lib/db/prisma';
import { MobileUserContext, Prisma, TransactionStatus } from "@prisma/client";
const { Decimal } = Prisma;
type Decimal = Prisma.Decimal;

/**
 * Get transaction totals for a user's wallet account within a date range.
 *
 * Only counts outgoing (fromAccountNumber) transactions - wallet tier
 * daily/monthly limits are spend limits, not total-throughput limits.
 * Failed and reversed transactions don't count against the limit since the
 * funds were never actually sent.
 */
export async function getTransactionTotals(
  mobileUserId: number,
  startDate: Date,
  endDate: Date
): Promise<{ total: Decimal; count: number }> {
  const walletAccounts = await prisma.mobileUserAccount.findMany({
    where: { mobileUserId, context: MobileUserContext.WALLET },
    select: { accountNumber: true },
  });

  const accountNumbers = walletAccounts.map((a: { accountNumber: string }) => a.accountNumber);
  if (accountNumbers.length === 0) {
    return { total: new Decimal(0), count: 0 };
  }

  const result = await prisma.fdhTransaction.aggregate({
    where: {
      fromAccountNumber: { in: accountNumbers },
      isReversal: false,
      status: {
        notIn: [
          TransactionStatus.FAILED,
          TransactionStatus.FAILED_PERMANENT,
          TransactionStatus.REVERSED,
        ],
      },
      createdAt: { gte: startDate, lt: endDate },
    },
    _sum: { amount: true },
    _count: true,
  });

  return {
    total: result._sum.amount ?? new Decimal(0),
    count: result._count,
  };
}

/**
 * Get daily transaction summary for a user
 */
export async function getDailyTransactionSummary(
  mobileUserId: number
): Promise<{ total: Decimal; count: number }> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  
  return await getTransactionTotals(mobileUserId, today, tomorrow);
}

/**
 * Get monthly transaction summary for a user
 */
export async function getMonthlyTransactionSummary(
  mobileUserId: number
): Promise<{ total: Decimal; count: number }> {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
  
  return await getTransactionTotals(mobileUserId, startOfMonth, endOfMonth);
}

/**
 * Check if transaction would exceed limits
 */
export async function wouldExceedLimits(
  mobileUserId: number,
  amount: Decimal
): Promise<{
  wouldExceed: boolean;
  reason?: string;
  limit?: string;
}> {
  const [daily, monthly] = await Promise.all([
    getDailyTransactionSummary(mobileUserId),
    getMonthlyTransactionSummary(mobileUserId)
  ]);
  
  const mobileUser = await prisma.mobileUser.findUnique({
    where: { id: mobileUserId },
    include: {
      kyc: {
        include: { walletTier: true }
      }
    }
  });
  
  if (!mobileUser?.kyc?.walletTier) {
    return {
      wouldExceed: true,
      reason: 'No tier assigned'
    };
  }
  
  const tier = mobileUser.kyc.walletTier;
  const amountNum = amount.toNumber();
  
  if (amount.greaterThan(tier.maxTransactionAmount)) {
    return {
      wouldExceed: true,
      reason: 'Exceeds maximum transaction amount',
      limit: tier.maxTransactionAmount.toString()
    };
  }
  
  if (daily.total.toNumber() + amountNum > tier.dailyTransactionLimit.toNumber()) {
    return {
      wouldExceed: true,
      reason: 'Would exceed daily transaction limit',
      limit: tier.dailyTransactionLimit.toString()
    };
  }
  
  if (monthly.total.toNumber() + amountNum > tier.monthlyTransactionLimit.toNumber()) {
    return {
      wouldExceed: true,
      reason: 'Would exceed monthly transaction limit',
      limit: tier.monthlyTransactionLimit.toString()
    };
  }
  
  return { wouldExceed: false };
}

/**
 * Get remaining limits for a user
 */
export async function getRemainingLimits(mobileUserId: number) {
  const [daily, monthly] = await Promise.all([
    getDailyTransactionSummary(mobileUserId),
    getMonthlyTransactionSummary(mobileUserId)
  ]);
  
  const mobileUser = await prisma.mobileUser.findUnique({
    where: { id: mobileUserId },
    include: {
      kyc: {
        include: { walletTier: true }
      }
    }
  });
  
  if (!mobileUser?.kyc?.walletTier) {
    return null;
  }
  
  const tier = mobileUser.kyc.walletTier;
  
  return {
    dailyAmount: {
      used: daily.total.toNumber(),
      limit: tier.dailyTransactionLimit.toNumber(),
      remaining: tier.dailyTransactionLimit.toNumber() - daily.total.toNumber(),
      percentage: Math.round((daily.total.toNumber() / tier.dailyTransactionLimit.toNumber()) * 100)
    },
    monthlyAmount: {
      used: monthly.total.toNumber(),
      limit: tier.monthlyTransactionLimit.toNumber(),
      remaining: tier.monthlyTransactionLimit.toNumber() - monthly.total.toNumber(),
      percentage: Math.round((monthly.total.toNumber() / tier.monthlyTransactionLimit.toNumber()) * 100)
    }
  };
}
