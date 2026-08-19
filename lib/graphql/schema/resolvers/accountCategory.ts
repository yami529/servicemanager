import { GraphQLError } from "graphql";
import { prisma } from "@/lib/db/prisma";
import type { GraphQLContext } from "@/lib/graphql/context";
import { ApprovalRequestType } from "@/lib/approval/types";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { invalidateMobileCategoryFilter } from "@/lib/graphql/account-category-filter";

/**
 * Check if an account category action requires maker-checker approval.
 * If approval is active, creates an approval request and throws an error
 * so the caller knows the action was routed through the approval flow.
 */
async function guardAccountCategoryAction(
  type: ApprovalRequestType,
  payload: unknown,
  context: GraphQLContext,
  targetEntityId?: string
): Promise<void> {
  const approvalCheck = await checkApprovalRequired(
    type,
    payload,
    context.adminUserId!.toString(),
    context.adminUser?.name ?? null,
    context.adminUser?.email ?? "",
    "AccountCategory",
    targetEntityId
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

export const accountCategoryResolvers = {
  Query: {
  accountCategories: async () => {
  const categories = await prisma.accountCategory.findMany({
    orderBy: { category: "asc" },
  });

  const categoriesWithNames = categories.map((cat: any) => ({
    ...cat,
    categoryName: cat.categoryName ?? null,
    dailyLimit: Number(cat.dailyLimit) || 0,
    weeklyLimit: Number(cat.weeklyLimit) || 0,
    monthlyLimit: Number(cat.monthlyLimit) || 0,
  }));

  return categoriesWithNames;
},
    accountCategory: async (_: unknown, { id }: { id: string }) => {
      const category = await prisma.accountCategory.findUnique({
        where: { id: parseInt(id) },
      });

      if (!category) return null;

      // Fetch category name from accounts table
      const account = await prisma.mobileUserAccount.findFirst({
        where: { categoryId: category.category },
        select: { categoryName: true },
      });

      return {
        ...category,
        categoryName: account?.categoryName || null,
        dailyLimit: Number(category.dailyLimit) || 0,
        weeklyLimit: Number(category.weeklyLimit) || 0,
        monthlyLimit: Number(category.monthlyLimit) || 0,
      };
    },
  },
  AccountCategory: {
    async approvalLock(parent: { id: string | number }, _: unknown, context: GraphQLContext) {
      const { getApprovalLockLoader } = await import("@/lib/graphql/dataloaders");
      return getApprovalLockLoader(context.loaders, "AccountCategory").load(String(parent.id));
    },
  },

  Mutation: {
    createAccountCategory: async (
      _: unknown,
      {
        input,
      }: {
        input: {
          category: string;
          categoryName?: string;
          displayToMobile?: boolean;
          dailyLimit?: number;
          weeklyLimit?: number;
          monthlyLimit?: number;
        };
      },
      context: GraphQLContext
    ) => {
      await guardAccountCategoryAction(
        ApprovalRequestType.ACCOUNT_CATEGORY_CREATE,
        { input },
        context
      );

      const category = await prisma.accountCategory.create({
        data: {
          category: input.category,
          categoryName: input.categoryName,
          displayToMobile: input.displayToMobile ?? true,
          dailyLimit: input.dailyLimit ?? 0,
          weeklyLimit: input.weeklyLimit ?? 0,
          monthlyLimit: input.monthlyLimit ?? 0,
        },
      });

      invalidateMobileCategoryFilter();

      return {
        ...category,
        dailyLimit: Number(category.dailyLimit) || 0,
        weeklyLimit: Number(category.weeklyLimit) || 0,
        monthlyLimit: Number(category.monthlyLimit) || 0,
      };
    },
    updateAccountCategory: async (
      _: unknown,
      {
        input,
      }: {
        input: {
          id: string;
          category?: string;
          categoryName?: string;
          displayToMobile?: boolean;
          dailyLimit?: number;
          weeklyLimit?: number;
          monthlyLimit?: number;
        };
      },
      context: GraphQLContext
    ) => {
      await guardAccountCategoryAction(
        ApprovalRequestType.ACCOUNT_CATEGORY_UPDATE,
        { id: input.id, input },
        context,
        input.id
      );

      const data: {
        category?: string;
        categoryName?: string;
        displayToMobile?: boolean;
        dailyLimit?: number;
        weeklyLimit?: number;
        monthlyLimit?: number;
      } = {};

      if (input.category !== undefined) {
        data.category = input.category;
      }
      if (input.categoryName !== undefined) {
      data.categoryName = input.categoryName;
      }
      if (input.displayToMobile !== undefined) {
        data.displayToMobile = input.displayToMobile;
      }
      if (input.dailyLimit !== undefined) {
        data.dailyLimit = input.dailyLimit;
      }
      if (input.weeklyLimit !== undefined) {
        data.weeklyLimit = input.weeklyLimit;
      }
      if (input.monthlyLimit !== undefined) {
        data.monthlyLimit = input.monthlyLimit;
      }

      const category = await prisma.accountCategory.update({
        where: { id: parseInt(input.id) },
        data,
      });

      invalidateMobileCategoryFilter();

      return {
        ...category,
        dailyLimit: Number(category.dailyLimit) || 0,
        weeklyLimit: Number(category.weeklyLimit) || 0,
        monthlyLimit: Number(category.monthlyLimit) || 0,
      };
    },
    deleteAccountCategory: async (
      _: unknown,
      { id }: { id: string },
      context: GraphQLContext
    ) => {
      await guardAccountCategoryAction(
        ApprovalRequestType.ACCOUNT_CATEGORY_DELETE,
        { id },
        context,
        id
      );

      await prisma.accountCategory.delete({
        where: { id: parseInt(id) },
      });

      invalidateMobileCategoryFilter();

      return true;
    },
  },
};
