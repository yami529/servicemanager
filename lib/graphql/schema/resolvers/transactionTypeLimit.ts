import { GraphQLError } from "graphql";
import { prisma } from "@/lib/db/prisma";
import type { GraphQLContext } from "@/lib/graphql/context";
import { ApprovalRequestType } from "@/lib/approval/types";
import { checkApprovalRequired } from "@/lib/approval/server-guard";

const ALL_LIMIT_TRANSACTION_TYPES = ["FDH_BANK", "EXTERNAL_BANK", "FDH_WALLET", "EXTERNAL_WALLET", "SELF", "BILLERS"] as const;

async function guardTransactionTypeLimitAction(
  payload: unknown,
  context: GraphQLContext
): Promise<void> {
  const approvalCheck = await checkApprovalRequired(
    ApprovalRequestType.TRANSACTION_TYPE_LIMIT_UPDATE,
    payload,
    context.adminUserId!.toString(),
    context.adminUser?.name ?? null,
    context.adminUser?.email ?? "",
    "TransactionTypeLimit"
  );

  if (approvalCheck.approvalRequired) {
    throw new GraphQLError(approvalCheck.message!, {
      extensions: {
        code: "APPROVAL_REQUIRED",
        requestId: approvalCheck.approvalRequest._id.toString(),
      },
    });
  }
}

export const transactionTypeLimitResolvers = {
  Query: {
    transactionTypeLimits: async () => {
      const categories = await prisma.accountCategory.findMany({ orderBy: { category: "asc" } });
      const existing = await prisma.transactionTypeLimit.findMany();
      const existingMap = new Map(existing.map((e: any) => [`${e.categoryId}:${e.transactionType}`, e]));

      const matrix: any[] = [];
      for (const category of categories) {
        for (const transactionType of ALL_LIMIT_TRANSACTION_TYPES) {
          const key = `${category.category}:${transactionType}`;
          const row = existingMap.get(key);
          matrix.push({
            id: row?.id ?? key,
            categoryId: category.category,
            transactionType,
            maxTransactionAmount: row ? Number(row.maxTransactionAmount) : 0,
            dailyLimit: row ? Number(row.dailyLimit) : 0,
            weeklyLimit: row ? Number(row.weeklyLimit) : 0,
            monthlyLimit: row ? Number(row.monthlyLimit) : 0,
          });
        }
      }
      return matrix;
    },
  },
  Mutation: {
    updateTransactionTypeLimits: async (
      _: unknown,
      {
        input,
      }: {
        input: {
          entries: Array<{
            categoryId: string;
            transactionType: string;
            maxTransactionAmount?: number;
            dailyLimit?: number;
            weeklyLimit?: number;
            monthlyLimit?: number;
          }>;
        };
      },
      context: GraphQLContext
    ) => {
      await guardTransactionTypeLimitAction({ input }, context);

      const results = await Promise.all(
        input.entries.map((entry) =>
          prisma.transactionTypeLimit.upsert({
            where: {
              categoryId_transactionType: {
                categoryId: entry.categoryId,
                transactionType: entry.transactionType as any,
              },
            },
            create: {
              categoryId: entry.categoryId,
              transactionType: entry.transactionType as any,
              maxTransactionAmount: entry.maxTransactionAmount ?? 0,
              dailyLimit: entry.dailyLimit ?? 0,
              weeklyLimit: entry.weeklyLimit ?? 0,
              monthlyLimit: entry.monthlyLimit ?? 0,
            },
            update: {
              ...(entry.maxTransactionAmount !== undefined ? { maxTransactionAmount: entry.maxTransactionAmount } : {}),
              ...(entry.dailyLimit !== undefined ? { dailyLimit: entry.dailyLimit } : {}),
              ...(entry.weeklyLimit !== undefined ? { weeklyLimit: entry.weeklyLimit } : {}),
              ...(entry.monthlyLimit !== undefined ? { monthlyLimit: entry.monthlyLimit } : {}),
            },
          })
        )
      );

      return {
        success: true,
        limits: results.map((r: any) => ({
          ...r,
          maxTransactionAmount: Number(r.maxTransactionAmount),
          dailyLimit: Number(r.dailyLimit),
          weeklyLimit: Number(r.weeklyLimit),
          monthlyLimit: Number(r.monthlyLimit),
        })),
      };
    },
  },
};
