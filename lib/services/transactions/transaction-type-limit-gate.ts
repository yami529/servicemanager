import { prisma } from "@/lib/db/prisma";
import {
  startOfDay,
  startOfWeek,
  startOfMonth,
  addDays,
  addMonths,
} from "@/lib/services/transactions/account-category-limits";
import { MobileUserContext, Prisma, TransactionType, TransferType, LimitTransactionType } from "@prisma/client";

const { Decimal } = Prisma;
type Decimal = Prisma.Decimal;

export enum LimitField {
  MAX_TRANSACTION = "maxTransactionAmount",
  DAILY = "dailyLimit",
  WEEKLY = "weeklyLimit",
  MONTHLY = "monthlyLimit",
}

export interface TransactionTypeLimitCheck {
  valid: boolean;
  reason?: string;
  limit?: string;
  field?: LimitField;
  transactionType?: LimitTransactionType;
}

export function classifyTransactionType(input: {
  sourceAccountContext: MobileUserContext;
  transferType?: TransferType | null;
  isBillerOrAirtime?: boolean;
}): LimitTransactionType | null {
  if (input.sourceAccountContext !== MobileUserContext.MOBILE_BANKING) {
    return null;
  }
  if (input.isBillerOrAirtime) {
    return LimitTransactionType.BILLERS;
  }
  switch (input.transferType) {
    case TransferType.FDH_BANK:
      return LimitTransactionType.FDH_BANK;
    case TransferType.EXTERNAL_BANK:
      return LimitTransactionType.EXTERNAL_BANK;
    case TransferType.FDH_WALLET:
      return LimitTransactionType.FDH_WALLET;
    case TransferType.EXTERNAL_WALLET:
      return LimitTransactionType.EXTERNAL_WALLET;
    case TransferType.SELF:
      return LimitTransactionType.SELF;
    default:
      return null;
  }
}

async function getTypeSpendTotal(
  accountNumber: string,
  transactionType: LimitTransactionType,
  startDate: Date,
  endDate: Date
): Promise<Decimal> {
  const where: any = {
    fromAccountNumber: accountNumber,
    isReversal: false,
    status: { notIn: ["FAILED", "FAILED_PERMANENT", "REVERSED"] },
    createdAt: { gte: startDate, lt: endDate },
  };

  if (transactionType === LimitTransactionType.BILLERS) {
    where.type = { in: [TransactionType.BILL_PAYMENT, TransactionType.AIRTIME] };
  } else {
    where.transferType = transactionType;
  }

  const result = await prisma.fdhTransaction.aggregate({ where, _sum: { amount: true } });
  return result._sum.amount ?? new Decimal(0);
}

export async function checkTransactionTypeLimit(params: {
  accountNumber: string;
  categoryId: string | null | undefined;
  sourceAccountContext: MobileUserContext;
  transferType?: TransferType | null;
  isBillerOrAirtime?: boolean;
  amount: Decimal;
}): Promise<TransactionTypeLimitCheck> {
  const transactionType = classifyTransactionType({
    sourceAccountContext: params.sourceAccountContext,
    transferType: params.transferType,
    isBillerOrAirtime: params.isBillerOrAirtime,
  });

  if (!transactionType) {
    return { valid: true };
  }

  if (!params.categoryId) {
    return { valid: true };
  }

  const limitRow = await prisma.transactionTypeLimit.findUnique({
    where: {
      categoryId_transactionType: {
        categoryId: params.categoryId,
        transactionType,
      },
    },
  });

  if (!limitRow) {
    return { valid: true };
  }

  if (limitRow.maxTransactionAmount.greaterThan(0) && params.amount.greaterThan(limitRow.maxTransactionAmount)) {
    return {
      valid: false,
      reason: `Transaction would exceed the ${transactionType} max-per-transaction limit`,
      limit: limitRow.maxTransactionAmount.toString(),
      field: LimitField.MAX_TRANSACTION,
      transactionType,
    };
  }

  const now = new Date();
  const checks: Array<{ field: LimitField; limit: Decimal; windowStart: Date; windowEnd: Date; label: string }> = [
    { field: LimitField.DAILY, limit: limitRow.dailyLimit, windowStart: startOfDay(now), windowEnd: addDays(startOfDay(now), 1), label: "daily" },
    { field: LimitField.WEEKLY, limit: limitRow.weeklyLimit, windowStart: startOfWeek(now), windowEnd: addDays(startOfWeek(now), 7), label: "weekly" },
    { field: LimitField.MONTHLY, limit: limitRow.monthlyLimit, windowStart: startOfMonth(now), windowEnd: addMonths(startOfMonth(now), 1), label: "monthly" },
  ];

  for (const check of checks) {
    if (check.limit.lessThanOrEqualTo(0)) continue;

    const spent = await getTypeSpendTotal(params.accountNumber, transactionType, check.windowStart, check.windowEnd);

    if (spent.plus(params.amount).greaterThan(check.limit)) {
      return {
        valid: false,
        reason: `Transaction would exceed the ${transactionType} ${check.label} limit`,
        limit: check.limit.toString(),
        field: check.field,
        transactionType,
      };
    }
  }

  return { valid: true };
}
