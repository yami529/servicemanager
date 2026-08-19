import { prisma } from "@/lib/db/prisma";
import { Prisma, TransactionStatus } from "@prisma/client";

const { Decimal } = Prisma;
type Decimal = Prisma.Decimal;

export interface AccountCategoryLimitCheck {
  valid: boolean;
  reason?: string;
  limit?: string;
  field?: "dailyLimit" | "weeklyLimit" | "monthlyLimit";
}

export function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function startOfWeek(date: Date): Date {
  const d = startOfDay(date);
  const day = d.getDay(); // 0 (Sun) - 6 (Sat)
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return d;
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function addMonths(date: Date, months: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

/**
 * Sum of outgoing (fromAccountNumber) transactions for a single account
 * within [startDate, endDate). Excludes failed/reversed transactions, since
 * those funds were never actually sent.
 */
async function getAccountSpendTotal(
  accountNumber: string,
  startDate: Date,
  endDate: Date
): Promise<Decimal> {
  const result = await prisma.fdhTransaction.aggregate({
    where: {
      fromAccountNumber: accountNumber,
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
  });

  return result._sum.amount ?? new Decimal(0);
}

/**
 * Checks a bank-account transfer against its AccountCategory's daily/weekly/
 * monthly spend limits. A limit of exactly 0 (the schema default, and what
 * every auto-enriched T24 category starts at before an admin configures a
 * real value) is treated as "not configured" and skipped - not a hard block.
 *
 * Accounts with no categoryId, or a categoryId with no matching
 * AccountCategory row, are unrestricted.
 */
export async function checkAccountCategoryLimits(
  accountNumber: string,
  categoryId: string | null | undefined,
  amount: Decimal
): Promise<AccountCategoryLimitCheck> {
  if (!categoryId) {
    return { valid: true };
  }

  const category = await prisma.accountCategory.findUnique({
    where: { category: categoryId },
  });

  if (!category) {
    return { valid: true };
  }

  const now = new Date();

  const checks: Array<{
    field: "dailyLimit" | "weeklyLimit" | "monthlyLimit";
    limit: Decimal;
    windowStart: Date;
    windowEnd: Date;
    label: string;
  }> = [
    {
      field: "dailyLimit",
      limit: category.dailyLimit,
      windowStart: startOfDay(now),
      windowEnd: addDays(startOfDay(now), 1),
      label: "daily limit",
    },
    {
      field: "weeklyLimit",
      limit: category.weeklyLimit,
      windowStart: startOfWeek(now),
      windowEnd: addDays(startOfWeek(now), 7),
      label: "weekly limit",
    },
    {
      field: "monthlyLimit",
      limit: category.monthlyLimit,
      windowStart: startOfMonth(now),
      windowEnd: addMonths(startOfMonth(now), 1),
      label: "monthly limit",
    },
  ];

  for (const check of checks) {
    if (check.limit.lessThanOrEqualTo(0)) continue; // not configured - unlimited

    const spent = await getAccountSpendTotal(accountNumber, check.windowStart, check.windowEnd);

    if (spent.plus(amount).greaterThan(check.limit)) {
      return {
        valid: false,
        reason: `Transaction would exceed the account category's ${check.label}`,
        limit: check.limit.toString(),
        field: check.field,
      };
    }
  }

  return { valid: true };
}
