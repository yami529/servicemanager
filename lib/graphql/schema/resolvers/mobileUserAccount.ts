import { prisma } from "@/lib/db/prisma";
import { MobileUserContext } from "@prisma/client";
import { PushNotificationService } from "@/lib/services/push-notification";
import { accountEvents, AccountEvent } from "@/lib/events/account-events";
import { pubsub, EVENTS } from "@/lib/graphql/pubsub";
import { publishAccountsUpdate } from "@/lib/graphql/publish-accounts-update";
import { auditLogger, AuditEventType } from "@/lib/audit";
import { withFilter } from "graphql-subscriptions";
import { assertEntityNotLocked } from "@/lib/approval/check-lock";
import { GraphQLError } from "graphql";
import { ApprovalRequestType } from "@/lib/approval/types";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { badInput, notFound } from "@/lib/graphql/errors";
import { getMobileCategoryFilter } from "@/lib/graphql/account-category-filter";

async function guardMobileUserAccountAction(
  type: ApprovalRequestType,
  payload: unknown,
  context: any,
  targetEntityId?: string
): Promise<void> {
  // Only enforce for admin actions
  if (!context.adminUserId && !context.adminId) {
    return;
  }

  const adminUserId = context.adminUserId;
  if (!adminUserId) {
    throw new GraphQLError("Authentication required", {
      extensions: { code: "UNAUTHENTICATED" },
    });
  }

  const approvalCheck = await checkApprovalRequired(
    type,
    payload,
    adminUserId.toString(),
    context.adminUser?.name ?? null,
    context.adminUser?.email ?? "",
    "MobileUserAccount",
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

export const mobileUserAccountResolvers = {
  Query: {
    async mobileUserAccounts(_parent: unknown, args: { userId: string; page?: number; pageSize?: number; search?: string; status?: string; category?: string }) {
      try {
        const userId = parseInt(args.userId);
        if (isNaN(userId)) {
          console.error(`Invalid userId for mobileUserAccounts: ${args.userId}`);
          return { data: [], pagination: { page: 1, pageSize: 10, total: 0, totalPages: 0 } };
        }

        const page = Math.max(1, args.page ?? 1);
        const pageSize = Math.max(1, args.pageSize ?? 10);
        const skip = (page - 1) * pageSize;

        const where: any = {
          mobileUserId: userId,
          ...await getMobileCategoryFilter(),
        };

        if (args.search) {
          where.OR = [
            { accountNumber: { contains: args.search, mode: "insensitive" } },
            { accountName: { contains: args.search, mode: "insensitive" } },
            { nickName: { contains: args.search, mode: "insensitive" } },
          ];
        }

        if (args.status && args.status !== "ALL") {
          switch (args.status.toUpperCase()) {
            case "ACTIVE":
              where.isActive = true;
              break;
            case "INACTIVE":
              where.isActive = false;
              break;
            case "PRIMARY":
              where.isPrimary = true;
              break;
          }
        }

        if (args.category && args.category !== "ALL") {
          where.categoryId = args.category;
        }

        const [accounts, total] = await Promise.all([
          prisma.mobileUserAccount.findMany({
            where,
            orderBy: [
              { isPrimary: 'desc' },
              { createdAt: 'asc' }
            ],
            skip,
            take: pageSize,
          }),
          prisma.mobileUserAccount.count({ where }),
        ]);

        return {
          data: accounts.map((account: any) => ({
            id: account.id.toString(),
            context: account.context,
            accountNumber: account.accountNumber,
            accountName: account.accountName,
            accountType: account.accountType,
            currency: account.currency,
            categoryId: account.categoryId,
            categoryName: account.categoryName,
            accountStatus: account.accountStatus,
            holderName: account.holderName,
            nickName: account.nickName,
            balance: account.balance?.toString() || null,
            workingBalance: account.workingBalance?.toString() || null,
            frozen: account.frozen,
            isHidden: account.isHidden,
            isPrimary: account.isPrimary,
            isActive: account.isActive,
            qrPayload: account.qrPayload ?? null,
            createdAt: account.createdAt.toISOString(),
            updatedAt: account.updatedAt.toISOString(),
          })),
          pagination: {
            page,
            pageSize,
            total,
            totalPages: Math.ceil(total / pageSize),
          },
        };
      } catch (error) {
        console.error("Error fetching mobileUserAccounts:", error);
        return { data: [], pagination: { page: 1, pageSize: 10, total: 0, totalPages: 0 } };
      }
    },

    async allMobileUserAccounts(_parent: unknown, args: { context?: MobileUserContext; page?: number; pageSize?: number; search?: string; status?: string; category?: string }) {
      try {
        const page = Math.max(1, args.page ?? 1);
        const pageSize = Math.max(1, args.pageSize ?? 10);
        const skip = (page - 1) * pageSize;

        const where: any = {
          ...(args.context ? { context: args.context } : {}),
          ...await getMobileCategoryFilter(),
        };

        if (args.search) {
          where.OR = [
            { accountNumber: { contains: args.search, mode: "insensitive" } },
            { accountName: { contains: args.search, mode: "insensitive" } },
            { holderName: { contains: args.search, mode: "insensitive" } },
            { accountType: { contains: args.search, mode: "insensitive" } },
            { categoryName: { contains: args.search, mode: "insensitive" } },
          ];
        }

        if (args.status && args.status !== "ALL") {
          switch (args.status.toUpperCase()) {
            case "ACTIVE":   where.isActive = true; break;
            case "INACTIVE": where.isActive = false; break;
            case "PRIMARY":  where.isPrimary = true; break;
          }
        }

        if (args.category && args.category !== "ALL") {
          where.categoryId = args.category;
        }

        const [accounts, total] = await Promise.all([
          prisma.mobileUserAccount.findMany({
            where,
            orderBy: [{ isPrimary: 'desc' }, { accountNumber: 'asc' }],
            skip,
            take: pageSize,
          }),
          prisma.mobileUserAccount.count({ where }),
        ]);

        return {
          data: accounts.map((account: any) => ({
            id: account.id.toString(),
            context: account.context,
            accountNumber: account.accountNumber,
            accountName: account.accountName,
            accountType: account.accountType,
            currency: account.currency,
            categoryId: account.categoryId,
            categoryName: account.categoryName,
            accountStatus: account.accountStatus,
            holderName: account.holderName,
            nickName: account.nickName,
            balance: account.balance?.toString() || null,
            workingBalance: account.workingBalance?.toString() || null,
            frozen: account.frozen,
            isHidden: account.isHidden,
            isPrimary: account.isPrimary,
            isActive: account.isActive,
            mobileUserId: account.mobileUserId.toString(),
            createdAt: account.createdAt.toISOString(),
            updatedAt: account.updatedAt.toISOString(),
          })),
          pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
        };
      } catch (error) {
        console.error("Error fetching allMobileUserAccounts:", error);
        return { data: [], pagination: { page: 1, pageSize: 10, total: 0, totalPages: 0 } };
      }
    },

    async mobileUserAccount(_parent: unknown, args: { accountNumber: string }) {
      try {
        const account = await prisma.mobileUserAccount.findFirst({
          where: {
            accountNumber: args.accountNumber,
            ...await getMobileCategoryFilter(),
          },
        });

        if (!account) {
          return null;
        }

        return {
          id: account.id.toString(),
          context: account.context,
          accountNumber: account.accountNumber,
          accountName: account.accountName,
          accountType: account.accountType,
          currency: account.currency,
          categoryId: account.categoryId,
          categoryName: account.categoryName,
          accountStatus: account.accountStatus,
          holderName: account.holderName,
          nickName: account.nickName,
          balance: account.balance?.toString() || null,
          workingBalance: account.workingBalance?.toString() || null,
          frozen: account.frozen,
          isHidden: account.isHidden,
          isPrimary: account.isPrimary,
          isActive: account.isActive,
          mobileUserId: account.mobileUserId.toString(),
          createdAt: account.createdAt.toISOString(),
          updatedAt: account.updatedAt.toISOString(),
        };
      } catch (error) {
        console.error("Error fetching mobileUserAccount:", error);
        return null;
      }
    }
  },

  Mutation: {
    async linkAccountToUser(
      _parent: unknown,
      args: {
        userId: string;
        accountNumber: string;
        accountName?: string;
        accountType?: string;
        isPrimary?: boolean;
      },
      context: any
    ) {
      const userId = parseInt(args.userId);

      // If context has userId (mobile user, not admin), only allow acting on own accounts
      if (context.userId && context.userId !== userId) {
        notFound("User");
      }

      await guardMobileUserAccountAction(
        ApprovalRequestType.MOBILE_USER_ACCOUNT_LINK,
        { userId: args.userId, accountNumber: args.accountNumber, accountName: args.accountName, accountType: args.accountType, isPrimary: args.isPrimary },
        context,
        args.userId
      );

      // Prevent conflicting changes while a pending approval exists on this user
      await assertEntityNotLocked("MobileUser", userId.toString());

      // If this is marked as primary, unset other primary accounts
      if (args.isPrimary) {
        await prisma.mobileUserAccount.updateMany({
          where: { mobileUserId: userId, isPrimary: true },
          data: { isPrimary: false }
        });
      }

      // If no accounts exist, make this one primary
      const existingCount = await prisma.mobileUserAccount.count({
        where: { mobileUserId: userId }
      });
      const isPrimary = args.isPrimary ?? (existingCount === 0);

      const account = await prisma.mobileUserAccount.create({
        data: {
          mobileUserId: userId,
          accountNumber: args.accountNumber,
          accountName: args.accountName,
          accountType: args.accountType,
          isPrimary
        }
      });

      // Emit ACCOUNT_LINKED event for enrichment and alert settings
      accountEvents.emit(AccountEvent.ACCOUNT_LINKED, {
        userId,
        accountId: account.id,
        accountNumber: account.accountNumber,
      });

      // Publish update to subscribers
      await publishAccountsUpdate(userId);

      return {
        id: account.id.toString(),
        accountNumber: account.accountNumber,
        accountName: account.accountName,
        accountType: account.accountType,
        currency: account.currency,
        nickName: account.nickName,
        balance: account.balance?.toString() || null,
        frozen: account.frozen,
        isHidden: account.isHidden,
        isPrimary: account.isPrimary,
        isActive: account.isActive,
        createdAt: account.createdAt.toISOString(),
        updatedAt: account.updatedAt.toISOString(),
      };
    },

    async unlinkAccountFromUser(
      _parent: unknown,
      args: { userId: string; accountId: string },
      context: any
    ) {
      const userId = parseInt(args.userId);
      const accountId = parseInt(args.accountId);

      // If context has userId (mobile user, not admin), only allow acting on own accounts
      if (context.userId && context.userId !== userId) {
        notFound("User");
      }

      await guardMobileUserAccountAction(
        ApprovalRequestType.MOBILE_USER_ACCOUNT_UNLINK,
        { userId: args.userId, accountId: args.accountId },
        context,
        args.accountId
      );

      // Prevent conflicting changes while a pending approval exists on this account
      await assertEntityNotLocked("MobileUserAccount", accountId.toString());

      const account = await prisma.mobileUserAccount.findUnique({
        where: { id: accountId }
      });

      if (!account || account.mobileUserId !== userId) {
        notFound("Account");
      }
      if (!account) notFound("Account");

      // If this was the primary account, promote another
      if (account.isPrimary) {
        const nextAccount = await prisma.mobileUserAccount.findFirst({
          where: {
            mobileUserId: userId,
            id: { not: accountId },
            isActive: true
          },
          orderBy: { createdAt: 'asc' }
        });

        if (nextAccount) {
          await prisma.mobileUserAccount.update({
            where: { id: nextAccount.id },
            data: { isPrimary: true }
          });
        }
      }

      await prisma.mobileUserAccount.delete({
        where: { id: accountId }
      });

      // Emit ACCOUNT_UNLINKED event
      if (!account) notFound("Account");

      accountEvents.emit(AccountEvent.ACCOUNT_UNLINKED, {
        userId,
        accountId,
        accountNumber: account.accountNumber,
      });

      // Publish update to subscribers
      await publishAccountsUpdate(userId);

      return true;
    },

    async setPrimaryAccount(
      _parent: unknown,
      args: { userId: string; accountId: string },
      context: any
    ) {
      const userId = parseInt(args.userId);
      const accountId = parseInt(args.accountId);

      // If context has userId (mobile user, not admin), only allow acting on own accounts
      if (context.userId && context.userId !== userId) {
        notFound("User");
      }

      await guardMobileUserAccountAction(
        ApprovalRequestType.MOBILE_USER_ACCOUNT_SET_PRIMARY,
        { userId: args.userId, accountId: args.accountId },
        context,
        args.accountId
      );

      // Prevent conflicting changes while a pending approval exists on this account
      await assertEntityNotLocked("MobileUserAccount", accountId.toString());

      // Verify account belongs to user
      const account = await prisma.mobileUserAccount.findUnique({
        where: { id: accountId }
      });

      if (!account || account.mobileUserId !== userId) {
        notFound("Account");
      }

      // Unset all primary accounts for this user
      await prisma.mobileUserAccount.updateMany({
        where: { mobileUserId: userId, isPrimary: true },
        data: { isPrimary: false }
      });

      // Set this account as primary
      await prisma.mobileUserAccount.update({
        where: { id: accountId },
        data: { isPrimary: true }
      });

      // Publish update to subscribers
      await publishAccountsUpdate(userId);

      return true;
    },

    async updateAccount(
      _parent: unknown,
      args: {
        accountId: string;
        accountName?: string;
        accountType?: string;
      },
      context: any
    ) {
      const accountId = parseInt(args.accountId);

      // If context has userId (mobile user), verify account ownership
      if (context.userId) {
        const existing = await prisma.mobileUserAccount.findUnique({
          where: { id: accountId }
        });

        if (!existing || existing.mobileUserId !== context.userId) {
          notFound("Account");
        }
      }

      const account = await prisma.mobileUserAccount.update({
        where: { id: accountId },
        data: {
          ...(args.accountName !== undefined && { accountName: args.accountName }),
          ...(args.accountType !== undefined && { accountType: args.accountType }),
        }
      });

      // Publish update to subscribers
      await publishAccountsUpdate(account.mobileUserId);

      return {
        id: account.id.toString(),
        accountNumber: account.accountNumber,
        accountName: account.accountName,
        accountType: account.accountType,
        currency: account.currency,
        nickName: account.nickName,
        balance: account.balance?.toString() || null,
        frozen: account.frozen,
        isHidden: account.isHidden,
        isPrimary: account.isPrimary,
        isActive: account.isActive,
        createdAt: account.createdAt.toISOString(),
        updatedAt: account.updatedAt.toISOString(),
      };
    },

    async setAccountNickname(
      _parent: unknown,
      args: {
        accountId: string;
        nickName: string;
      },
      context: any
    ) {
      const accountId = parseInt(args.accountId);

      // If context has userId (mobile user), verify account ownership
      if (context.userId) {
        const account = await prisma.mobileUserAccount.findUnique({
          where: { id: accountId }
        });

        if (!account || account.mobileUserId !== context.userId) {
          notFound("Account");
        }
      }

      const updatedAccount = await prisma.mobileUserAccount.update({
        where: { id: accountId },
        data: { nickName: args.nickName }
      });

      // Publish update to subscribers
      await publishAccountsUpdate(updatedAccount.mobileUserId);

      return {
        id: updatedAccount.id.toString(),
        accountNumber: updatedAccount.accountNumber,
        accountName: updatedAccount.accountName,
        accountType: updatedAccount.accountType,
        currency: updatedAccount.currency,
        nickName: updatedAccount.nickName,
        balance: updatedAccount.balance?.toString() || null,
        frozen: updatedAccount.frozen,
        isHidden: updatedAccount.isHidden,
        isPrimary: updatedAccount.isPrimary,
        isActive: updatedAccount.isActive,
        createdAt: updatedAccount.createdAt.toISOString(),
        updatedAt: updatedAccount.updatedAt.toISOString(),
      };
    },

    async freezeAccount(
      _parent: unknown,
      args: { accountId: string },
      context: any
    ) {
      const accountId = parseInt(args.accountId);

      // If context has userId (mobile user), verify account ownership
      if (context.userId) {
        const account = await prisma.mobileUserAccount.findUnique({
          where: { id: accountId }
        });

        if (!account || account.mobileUserId !== context.userId) {
          notFound("Account");
        }
      }

      await guardMobileUserAccountAction(
        ApprovalRequestType.MOBILE_USER_ACCOUNT_FREEZE,
        { accountId: args.accountId },
        context,
        args.accountId
      );

      const updatedAccount = await prisma.mobileUserAccount.update({
        where: { id: accountId },
        data: { frozen: true }
      });

      const result = {
        id: updatedAccount.id.toString(),
        accountNumber: updatedAccount.accountNumber,
        accountName: updatedAccount.accountName,
        accountType: updatedAccount.accountType,
        currency: updatedAccount.currency,
        nickName: updatedAccount.nickName,
        balance: updatedAccount.balance?.toString() || null,
        frozen: updatedAccount.frozen,
        isHidden: updatedAccount.isHidden,
        isPrimary: updatedAccount.isPrimary,
        isActive: updatedAccount.isActive,
        createdAt: updatedAccount.createdAt.toISOString(),
        updatedAt: updatedAccount.updatedAt.toISOString(),
      };

      // Send push notification
      try {
        await PushNotificationService.sendAccountFrozenAlert(
          updatedAccount.mobileUserId,
          updatedAccount.accountNumber,
          true
        );
      } catch (error) {
        console.error("Failed to send freeze notification:", error);
      }

      // Publish update to subscribers
      await publishAccountsUpdate(updatedAccount.mobileUserId);

      // Audit log account freeze
      auditLogger.logAccountAction({
        userId: context.userId || context.adminId || 0,
        accountNumber: updatedAccount.accountNumber,
        action: 'frozen',
        details: {
          accountId,
          initiatedBy: context.adminId ? 'admin' : 'user',
        },
      });

      return result;
    },

    async unfreezeAccount(
      _parent: unknown,
      args: { accountId: string },
      context: any
    ) {
      const accountId = parseInt(args.accountId);

      // If context has userId (mobile user), verify account ownership
      if (context.userId) {
        const account = await prisma.mobileUserAccount.findUnique({
          where: { id: accountId }
        });

        if (!account || account.mobileUserId !== context.userId) {
          notFound("Account");
        }
      }

      await guardMobileUserAccountAction(
        ApprovalRequestType.MOBILE_USER_ACCOUNT_UNFREEZE,
        { accountId: args.accountId },
        context,
        args.accountId
      );

      const updatedAccount = await prisma.mobileUserAccount.update({
        where: { id: accountId },
        data: { frozen: false }
      });

      const result = {
        id: updatedAccount.id.toString(),
        accountNumber: updatedAccount.accountNumber,
        accountName: updatedAccount.accountName,
        accountType: updatedAccount.accountType,
        currency: updatedAccount.currency,
        nickName: updatedAccount.nickName,
        balance: updatedAccount.balance?.toString() || null,
        frozen: updatedAccount.frozen,
        isHidden: updatedAccount.isHidden,
        isPrimary: updatedAccount.isPrimary,
        isActive: updatedAccount.isActive,
        createdAt: updatedAccount.createdAt.toISOString(),
        updatedAt: updatedAccount.updatedAt.toISOString(),
      };

      // Send push notification
      try {
        await PushNotificationService.sendAccountFrozenAlert(
          updatedAccount.mobileUserId,
          updatedAccount.accountNumber,
          false
        );
      } catch (error) {
        console.error("Failed to send unfreeze notification:", error);
      }

      // Publish update to subscribers
      await publishAccountsUpdate(updatedAccount.mobileUserId);

      // Audit log account unfreeze
      auditLogger.logAccountAction({
        userId: context.userId || context.adminId || 0,
        accountNumber: updatedAccount.accountNumber,
        action: 'unfrozen',
        details: {
          accountId,
          initiatedBy: context.adminId ? 'admin' : 'user',
        },
      });

      return result;
    },

    async hideAccount(
      _parent: unknown,
      args: { accountId: string },
      context: any
    ) {
      const accountId = parseInt(args.accountId);

      // If context has userId (mobile user), verify account ownership
      if (context.userId) {
        const account = await prisma.mobileUserAccount.findUnique({
          where: { id: accountId }
        });

        if (!account || account.mobileUserId !== context.userId) {
          notFound("Account");
        }
        if (!account) notFound("Account");

        // Cannot hide primary account
        if (account.isPrimary) {
          badInput("Cannot hide primary account");
        }
      }

      const updatedAccount = await prisma.mobileUserAccount.update({
        where: { id: accountId },
        data: { isHidden: true }
      });

      // Publish update to subscribers
      await publishAccountsUpdate(updatedAccount.mobileUserId);

      return {
        id: updatedAccount.id.toString(),
        accountNumber: updatedAccount.accountNumber,
        accountName: updatedAccount.accountName,
        accountType: updatedAccount.accountType,
        currency: updatedAccount.currency,
        nickName: updatedAccount.nickName,
        balance: updatedAccount.balance?.toString() || null,
        frozen: updatedAccount.frozen,
        isHidden: updatedAccount.isHidden,
        isPrimary: updatedAccount.isPrimary,
        isActive: updatedAccount.isActive,
        createdAt: updatedAccount.createdAt.toISOString(),
        updatedAt: updatedAccount.updatedAt.toISOString(),
      };
    },

    async unhideAccount(
      _parent: unknown,
      args: { accountId: string },
      context: any
    ) {
      const accountId = parseInt(args.accountId);

      // If context has userId (mobile user), verify account ownership
      if (context.userId) {
        const account = await prisma.mobileUserAccount.findUnique({
          where: { id: accountId }
        });

        if (!account || account.mobileUserId !== context.userId) {
          notFound("Account");
        }
      }

      const updatedAccount = await prisma.mobileUserAccount.update({
        where: { id: accountId },
        data: { isHidden: false }
      });

      // Publish update to subscribers
      await publishAccountsUpdate(updatedAccount.mobileUserId);

      return {
        id: updatedAccount.id.toString(),
        accountNumber: updatedAccount.accountNumber,
        accountName: updatedAccount.accountName,
        accountType: updatedAccount.accountType,
        currency: updatedAccount.currency,
        nickName: updatedAccount.nickName,
        balance: updatedAccount.balance?.toString() || null,
        frozen: updatedAccount.frozen,
        isHidden: updatedAccount.isHidden,
        isPrimary: updatedAccount.isPrimary,
        isActive: updatedAccount.isActive,
        createdAt: updatedAccount.createdAt.toISOString(),
        updatedAt: updatedAccount.updatedAt.toISOString(),
      };
    },

    // Trigger account discovery for a user
    async triggerAccountDiscovery(_parent: unknown, args: { userId: string }) {
      const userId = parseInt(args.userId);
      if (isNaN(userId)) {
        badInput("Invalid userId");
      }

      // Get user info
      const user = await prisma.mobileUser.findUnique({
        where: { id: userId },
        select: { customerNumber: true, context: true },
      });

      if (!user) {
        notFound("User");
      }
      if (!user) notFound("User");

      if (!user.customerNumber) {
        return {
          success: false,
          message: "User does not have a customer number",
          accountsAdded: 0,
          accountsDeactivated: 0,
        };
      }

      // Import and trigger discovery
      const { accountDiscoveryService } = await import(
        "@/lib/services/background/account-discovery"
      );

      const result = await accountDiscoveryService.discoverForUser(userId);

      // Publish subscription event for real-time updates in admin UI
      const { publishAccountsUpdate } = await import(
        "@/lib/graphql/publish-accounts-update"
      );
      await publishAccountsUpdate(userId);

      return {
        success: true,
        message: `Discovery completed: ${result.added} account(s) added, ${result.deactivated} deactivated`,
        accountsAdded: result.added,
        accountsDeactivated: result.deactivated,
      };
    },
  },

  Subscription: {
    accountsUpdated: {
      subscribe: withFilter(
        () => pubsub.asyncIterator(EVENTS.ACCOUNTS_UPDATED),
        (payload: any, args: { userId?: string } | undefined, context: any) => {
          // Mobile callers may only subscribe to their own account updates;
          // admins may watch any user's updates.
          if (context?.userId && String(context.userId) !== args?.userId) {
            return false;
          }
          return payload.userId === args?.userId;
        },
      ),
      resolve: (payload: any) => payload,
    },
  },
};
