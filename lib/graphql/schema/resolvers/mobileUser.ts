import { prisma } from "@/lib/db/prisma";
import type { GraphQLContext } from "@/lib/graphql/context";
import { pubsub, EVENTS } from "../../pubsub";
import { WalletTierService } from "@/lib/services/wallet-tiers";
import bcrypt from "bcryptjs";
import { AuditStatus, AuditUserType, auditLogger, AuditEventType } from "@/lib/audit";
import { GraphQLError } from "graphql";
import { assertEntityNotLocked } from "@/lib/approval/check-lock";
import { ApprovalRequestType } from "@/lib/approval/types";
import { checkApprovalRequired } from "@/lib/approval/server-guard";

import { badInput, notFound } from "@/lib/graphql/errors";
import { normalizePhoneNumberAsync } from "@/lib/utils/phone";


type CreateMobileUserInput = {
  context: string;
  username?: string;
  phoneNumber?: string;
  passwordHash?: string;
};

type CreateWalletUserInput = {
  phoneNumber: string;
  walletTierId: number;
  firstName?: string;
  lastName?: string;
  email?: string;
  idNumber?: string;
  idImage?: string;
  dateOfBirth?: string;
  occupation?: string;
  employerName?: string;
  sourceOfFunds?: string;
  autoApproveKyc?: boolean;
};

type UpdateMobileUserInput = {
  id: string;
  isActive?: boolean;
};

/**
 * Check if a mobile user action requires maker-checker approval.
 * If approval is active, creates an approval request and throws an error
 * so the caller knows the action was routed through the approval flow.
 */
async function guardMobileUserAction(
  type: ApprovalRequestType,
  payload: unknown,
  context: any,
  targetEntityId?: string
): Promise<void> {
  const approvalCheck = await checkApprovalRequired(
    type,
    payload,
    context.adminUserId?.toString() ?? '',
    context.adminUser?.name ?? null,
    context.adminUser?.email ?? '',
    'MobileUser',
    targetEntityId
  );
  if (approvalCheck.approvalRequired) {
    throw new GraphQLError(approvalCheck.message!, {
      extensions: { code: 'APPROVAL_REQUIRED', requestId: approvalCheck.approvalRequest._id.toString() },
    });
  }
}

export const mobileUserResolvers = {
  MobileUser: {
    // Field resolver for accounts array
    async accounts(parent: any, _args: any, context: GraphQLContext) {
      const accounts = await context.loaders.accountsByUserId.load(parseInt(parent.id));

      return accounts.map((account: any) => ({
        id: account.id.toString(),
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
        frozen: account.frozen ?? false,
        isHidden: account.isHidden ?? false,
        isPrimary: account.isPrimary ?? false,
        isActive: account.isActive ?? false,
        mobileUserId: account.mobileUserId.toString(),
        createdAt: account.createdAt.toISOString(),
        updatedAt: account.updatedAt.toISOString(),
      }));
    },

    // Field resolver for primary account
    async primaryAccount(parent: any, _args: any, context: GraphQLContext) {
      const account = await context.loaders.primaryAccountByUserId.load(parseInt(parent.id));

      if (!account) return null;

      return {
        id: account.id.toString(),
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
        frozen: account.frozen ?? false,
        isHidden: account.isHidden ?? false,
        isPrimary: account.isPrimary ?? false,
        isActive: account.isActive ?? false,
        qrPayload: account.qrPayload ?? null,
        mobileUserId: account.mobileUserId.toString(),
        createdAt: account.createdAt.toISOString(),
        updatedAt: account.updatedAt.toISOString(),
      };
    },

    // Field resolver for profile
    async profile(parent: any, _args: any, context: GraphQLContext) {
      const profile = await context.loaders.profileByUserId.load(parseInt(parent.id));

      if (!profile) return null;

      return {
        id: profile.id.toString(),
        mobileUserId: profile.mobileUserId,
        firstName: profile.firstName,
        lastName: profile.lastName,
        email: profile.email,
        secondaryPhone: profile.secondaryPhone,
        address: profile.address,
        city: profile.city,
        country: profile.country,
        zip: profile.zip,
        createdAt: profile.createdAt.toISOString(),
        updatedAt: profile.updatedAt.toISOString(),
      };
    },

    // Field resolver for wallet tier (for WALLET context users)
    async walletTier(parent: any, _args: any, context: GraphQLContext) {
      if (parent.context !== 'WALLET') return null;

      const kyc = await context.loaders.kycWithWalletTierByUserId.load(parseInt(parent.id));

      if (!kyc?.walletTier) return null;

      return {
        id: kyc.walletTier.id,
        name: kyc.walletTier.name,
        position: kyc.walletTier.position,
        isDefault: kyc.walletTier.isDefault,
        allowSelfRegistration: kyc.walletTier.allowSelfRegistration,
        allowSelfUpgradeTo: kyc.walletTier.allowSelfUpgradeTo,
        maximumBalance: kyc.walletTier.maximumBalance,
        maxTransactionAmount: kyc.walletTier.maxTransactionAmount,
        dailyTransactionLimit: kyc.walletTier.dailyTransactionLimit,
        monthlyTransactionLimit: kyc.walletTier.monthlyTransactionLimit,
      };
    },
    // Check if secret is set
    hasSecret(parent: any) {
      return !!parent.secretHash;
    },

    // Field resolver for merchant (linked via shared customerNumber)
    async merchant(parent: any) {
      if (!parent.customerNumber) return null;
      return prisma.merchant.findUnique({
        where: { customerNumber: parent.customerNumber },
      });
    },

    // Field resolver for deregisteredByClient (third-party API client)
    async deregisteredByClient(parent: any) {
      if (!parent.deregisteredBy) return null;
      const adminId = parseInt(parent.deregisteredBy, 10);
      if (!isNaN(adminId)) return null; // it's an admin user, not a client
      const client = await prisma.thirdPartyClient.findUnique({
        where: { id: parent.deregisteredBy },
        select: { id: true, name: true },
      });
      return client ?? null;
    },

    // Field resolver for deregisteredByAdmin
    async deregisteredByAdmin(parent: any, _args: any, context: GraphQLContext) {
      if (!parent.deregisteredBy) return null;
      const adminId = parseInt(parent.deregisteredBy, 10);
      if (isNaN(adminId)) return null;
      const admin = await context.loaders.adminUserById.load(adminId);
      if (!admin) return null;
      return {
        id: admin.id,
        email: admin.email,
        name: admin.name,
        isActive: admin.isActive,
        createdAt: admin.createdAt.toISOString(),
        updatedAt: admin.updatedAt.toISOString(),
      };
    },

    // Field resolver for onboardedByAdmin
    async onboardedByAdmin(parent: any, _args: any, context: GraphQLContext) {
      if (!parent.onboardedBy) return null;
      const admin = await context.loaders.adminUserById.load(parent.onboardedBy);
      if (!admin) return null;
      return {
        id: admin.id,
        email: admin.email,
        name: admin.name,
        isActive: admin.isActive,
        createdAt: admin.createdAt.toISOString(),
        updatedAt: admin.updatedAt.toISOString(),
      };
    },

    async approvalLock(parent: { id: number }, _: unknown, context: GraphQLContext) {
      const { getApprovalLockLoader } = await import("@/lib/graphql/dataloaders");
      return getApprovalLockLoader(context.loaders, "MobileUser").load(String(parent.id));
    },
  },

  Query: {
    async mobileUser(_parent: unknown, args: { id: string }, context: any) {
      const user = await context.loaders.mobileUserById.load(parseInt(args.id));
      if (!user) return null;
      return {
        ...user,
        id: user.id.toString(),
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      };
    },
    async mobileUsers(
      _parent: unknown,
      args: { page?: number; pageSize?: number; search?: string; context?: string; customerNumber?: string; status?: string; createdFrom?: string; createdTo?: string },
      context: any
    ) {

      const page = Math.max(1, args.page ?? 1);
      const pageSize = Math.max(1, args.pageSize ?? 20);
      const skip = (page - 1) * pageSize;

      const where: any = {};
      if (args.context) where.context = args.context;
      if (args.customerNumber) where.customerNumber = args.customerNumber;
      if (args.status) {
        switch (args.status.toUpperCase()) {
          case "ACTIVE":
            where.isActive = true;
            where.isBlocked = false;
            where.isDeregistered = false;
            break;
          case "INACTIVE":
            where.isActive = false;
            where.isBlocked = false;
            where.isDeregistered = false;
            break;
          case "BLOCKED":
            where.isBlocked = true;
            where.isDeregistered = false;
            break;
          case "DEREGISTERED":
            where.isDeregistered = true;
            break;
        }
      }
      if (args.createdFrom || args.createdTo) {
        where.createdAt = {};
        if (args.createdFrom) {
          where.createdAt.gte = new Date(args.createdFrom);
        }
        if (args.createdTo) {
          // Set to end of day
          const endDate = new Date(args.createdTo);
          endDate.setHours(23, 59, 59, 999);
          where.createdAt.lte = endDate;
        }
      }
      if (args.search) {
        where.OR = [
          { username: { contains: args.search, mode: "insensitive" } },
          { phoneNumber: { contains: args.search, mode: "insensitive" } },
          { customerNumber: { contains: args.search, mode: "insensitive" } },
        ];
      }

      const [mobileUsers, total] = await Promise.all([
        prisma.mobileUser.findMany({
          where,
          select: {
            id: true,
            context: true,
            username: true,
            phoneNumber: true,
            customerNumber: true,
            isActive: true,
            isBlocked: true,
            isDeregistered: true,
            deregisteredAt: true,
            deregisteredBy: true,
            blockedAt: true,
            blockedBy: true,
            blockReason: true,
            onboardedBy: true,
            secretHash: true,
            allowMultiSession: true,
            registeredAtBranchId: true,
            createdAt: true,
            updatedAt: true,
          },
          orderBy: { createdAt: "desc" },
          skip,
          take: pageSize,
        }),
        prisma.mobileUser.count({ where }),
      ]);

      return {
        data: mobileUsers.map((mobileUser: any) => ({
          id: mobileUser.id,
          context: mobileUser.context,
          username: mobileUser.username,
          phoneNumber: mobileUser.phoneNumber,
          customerNumber: mobileUser.customerNumber,
          isActive: mobileUser.isActive,
          isBlocked: mobileUser.isBlocked,
          isDeregistered: mobileUser.isDeregistered,
          deregisteredAt: mobileUser.deregisteredAt?.toISOString() || null,
          deregisteredBy: mobileUser.deregisteredBy,
          blockedAt: mobileUser.blockedAt?.toISOString() || null,
          blockedBy: mobileUser.blockedBy,
          blockReason: mobileUser.blockReason,
          onboardedBy: mobileUser.onboardedBy,
          createdAt: mobileUser.createdAt.toISOString(),
          updatedAt: mobileUser.updatedAt.toISOString(),
        })),
        pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
      };
    },
  },
  Mutation: {
    async createMobileUser(_parent: unknown, args: { input: CreateMobileUserInput }, context: any) {

      await guardMobileUserAction(
        ApprovalRequestType.MOBILE_USER_CREATE,
        { input: args.input },
        context
      );

      const phoneNumber = args.input.phoneNumber
        ? await normalizePhoneNumberAsync(args.input.phoneNumber)
        : args.input.phoneNumber;

      const user = await prisma.mobileUser.create({
        data: {
          context: args.input.context as any,
          username: args.input.username,
          phoneNumber,
          passwordHash: args.input.passwordHash,
        },
      });

      // If WALLET context, automatically set up wallet account and assign default tier
      if (args.input.context === 'WALLET') {
        try {
          // Assign default tier
          await WalletTierService.assignDefaultTier(user.id);

          // Create wallet account (phoneNumber as accountNumber)
          await WalletTierService.getOrCreateWalletAccount(user.id);
        } catch (error) {
          console.error('Error setting up wallet for new user:', error);
          // Don't fail user creation if tier/account setup fails
        }
      }

      const formattedUser = {
        id: user.id,
        context: user.context,
        username: user.username,
        phoneNumber: user.phoneNumber,
        isActive: user.isActive,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      };

      pubsub.publish(EVENTS.MOBILE_USER_CREATED, formattedUser);

      return formattedUser;
    },
    async createWalletUser(_parent: unknown, args: { input: CreateWalletUserInput }, context: any) {

      await guardMobileUserAction(
        ApprovalRequestType.MOBILE_USER_CREATE,
        { input: args.input },
        context
      );

      // Validate the selected tier exists
      const selectedTier = await prisma.walletTier.findUnique({
        where: { id: args.input.walletTierId },
      });
      if (!selectedTier) {
        throw new GraphQLError('Selected wallet tier not found', {
          extensions: { code: 'BAD_USER_INPUT' },
        });
      }

      // Auto-generate a 6-digit numeric temporary password for wallet users
      const tempPassword = Math.floor(100000 + Math.random() * 900000).toString();
      const passwordHash = await bcrypt.hash(tempPassword, 12);

      const walletPhone = await normalizePhoneNumberAsync(args.input.phoneNumber);

      const user = await prisma.$transaction(async (tx) => {
        // Create mobile user
        const mobileUser = await tx.mobileUser.create({
          data: {
            context: 'WALLET',
            phoneNumber: walletPhone,
            passwordHash,
          },
        });

        // Create profile if any profile fields provided
        if (args.input.firstName || args.input.lastName || args.input.email) {
          await tx.mobileUserProfile.create({
            data: {
              mobileUserId: mobileUser.id,
              firstName: args.input.firstName || null,
              lastName: args.input.lastName || null,
              email: args.input.email || null,
            },
          });
        }

        // Create KYC record with selected tier and any provided fields
        const kycData: any = {
          mobileUserId: mobileUser.id,
          walletTierId: selectedTier.id,
          idNumber: args.input.idNumber || null,
          idImage: args.input.idImage || null,
          dateOfBirth: args.input.dateOfBirth ? new Date(args.input.dateOfBirth) : null,
          occupation: args.input.occupation || null,
          employerName: args.input.employerName || null,
          sourceOfFunds: args.input.sourceOfFunds || null,
          kycComplete: args.input.autoApproveKyc ?? false,
          kycVerifiedAt: args.input.autoApproveKyc ? new Date() : null,
        };
        await tx.mobileUserKYC.create({ data: kycData });

        return mobileUser;
      });

      // Create wallet account (phoneNumber as accountNumber)
      try {
        await WalletTierService.getOrCreateWalletAccount(user.id);
      } catch (error) {
        console.error('Error creating wallet account for new user:', error);
      }

      const formattedUser = {
        id: user.id,
        context: user.context,
        username: user.username,
        phoneNumber: user.phoneNumber,
        isActive: user.isActive,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      };

      pubsub.publish(EVENTS.MOBILE_USER_CREATED, formattedUser);

      return {
        user: formattedUser,
        tempPassword,
      };
    },
    async updateMobileUser(_parent: unknown, args: { input: UpdateMobileUserInput }, context: any) {

      await guardMobileUserAction(
        ApprovalRequestType.MOBILE_USER_UPDATE,
        { id: args.input.id, input: args.input },
        context,
        args.input.id
      );

      const user = await prisma.mobileUser.update({
        where: { id: parseInt(args.input.id) },
        data: {
          isActive: args.input.isActive,
        },
      });

      const formattedUser = {
        id: user.id,
        context: user.context,
        username: user.username,
        phoneNumber: user.phoneNumber,
        isActive: user.isActive,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      };

      pubsub.publish(EVENTS.MOBILE_USER_UPDATED, formattedUser);

      return formattedUser;
    },
    async setMemoWord(_parent: unknown, args: { memoWord: string; verifiedToken?: string }, context: any) {

      // Check if user already has a memo word
      const existingUser = await prisma.mobileUser.findUnique({
        where: { id: context.userId },
        select: { secretHash: true },
      });

      if (!existingUser) {
        notFound("User");
      }
      if (!existingUser) notFound("User");

      // Changing an existing memo word requires a verifiedToken from verifyOtp(purpose: MEMO_WORD)
      if (existingUser.secretHash) {
        if (!args.verifiedToken) {
          badInput("Verification required to change existing memo word. Please complete OTP verification first.");
        }
        if (!args.verifiedToken) badInput("Verified token is required");

        const { OtpService, OtpPurpose } = await import("@/lib/services/otp-service");
        try {
          await OtpService.consumeVerifiedToken(args.verifiedToken, OtpPurpose.MEMO_WORD);
        } catch (e: any) {
          badInput(e.message);
        }
      }

      // Hash the new memo word
      const hashedSecret = await bcrypt.hash(args.memoWord, 12);

      const user = await prisma.mobileUser.update({
        where: { id: context.userId },
        data: { secretHash: hashedSecret },
      });

      if (!existingUser) notFound("User");

      return {
        success: true,
        message: existingUser.secretHash
          ? "Memo word changed successfully"
          : "Memo word set successfully",
        user: {
          id: user.id,
          context: user.context,
          username: user.username,
          phoneNumber: user.phoneNumber,
          isActive: user.isActive,
          secretHash: user.secretHash,
          createdAt: user.createdAt.toISOString(),
          updatedAt: user.updatedAt.toISOString(),
        },
        token: null, // Token already exists on client
        appStructure: await prisma.appScreen.findMany({
          where: {
            context: user.context,
            isActive: true,
          },
          include: {
            pages: {
              where: { isActive: true },
              orderBy: { order: "asc" },
            },
          },
          orderBy: { order: "asc" },
        }).then((screens: any) => screens.map((screen: any) => ({
          id: screen.id,
          name: screen.name,
          context: screen.context,
          icon: screen.icon,
          order: screen.order,
          isActive: screen.isActive,
          isTesting: screen.isTesting,
          pages: screen.pages.map((page: any) => ({
            id: page.id,
            name: page.name,
            icon: page.icon,
            order: page.order,
            isActive: page.isActive,
            isTesting: page.isTesting,
            screenId: page.screenId,
            createdAt: page.createdAt.toISOString(),
            updatedAt: page.updatedAt.toISOString(),
          })),
          createdAt: screen.createdAt.toISOString(),
          updatedAt: screen.updatedAt.toISOString(),
        })))
      };
    },

    async blockMobileUser(
      _parent: unknown,
      args: { input: { userId: string; reason?: string } },
      context: any
    ) {
      const userId = parseInt(args.input.userId);
      const adminId = context.adminId;

      await guardMobileUserAction(
        ApprovalRequestType.MOBILE_USER_BLOCK,
        { userId: args.input.userId, reason: args.input.reason },
        context,
        args.input.userId
      );

      // Block the user and revoke all sessions in a transaction
      const [user] = await prisma.$transaction([
        prisma.mobileUser.update({
          where: { id: userId },
          data: {
            isActive: false,
            isBlocked: true,
            blockedAt: new Date(),
            blockedBy: adminId || null,
            blockReason: args.input.reason || null,
          },
        }),
        // Revoke all active sessions
        prisma.deviceSession.updateMany({
          where: {
            mobileUserId: userId,
            isActive: true,
          },
          data: {
            isActive: false,
            revokedAt: new Date(),
            revokedReason: "User blocked by administrator",
          },
        }),
      ]);

      const formattedUser = {
        id: user.id,
        context: user.context,
        username: user.username,
        phoneNumber: user.phoneNumber,
        customerNumber: user.customerNumber,
        isActive: user.isActive,
        isBlocked: user.isBlocked,
        blockedAt: user.blockedAt?.toISOString() || null,
        blockedBy: user.blockedBy,
        blockReason: user.blockReason,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      };

      pubsub.publish(EVENTS.MOBILE_USER_UPDATED, formattedUser);

      // Audit log user block
      auditLogger.log({
        eventType: AuditEventType.USER_LOCKED,
        userId: adminId,
        userType: AuditUserType.ADMIN,
        action: `Blocked user ${user.username || user.phoneNumber}`,
        entityType: 'MobileUser',
        entityId: userId.toString(),
        entityName: user.username || user.phoneNumber || undefined,
        status: AuditStatus.SUCCESS,
        details: {
          reason: args.input.reason,
          blockedUserId: userId,
        },
        source: 'admin-panel',
      });

      return formattedUser;
    },

    async unblockMobileUser(_parent: unknown, args: { userId: string }, context: any) {
      const userId = parseInt(args.userId);

      await guardMobileUserAction(
        ApprovalRequestType.MOBILE_USER_UNBLOCK,
        { userId: args.userId },
        context,
        args.userId
      );

      const user = await prisma.mobileUser.update({
        where: { id: userId },
        data: {
          isActive: true,
          isBlocked: false,
          blockedAt: null,
          blockedBy: null,
          blockReason: null,
        },
      });

      const formattedUser = {
        id: user.id,
        context: user.context,
        username: user.username,
        phoneNumber: user.phoneNumber,
        customerNumber: user.customerNumber,
        isActive: user.isActive,
        isBlocked: user.isBlocked,
        blockedAt: null,
        blockedBy: null,
        blockReason: null,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      };

      pubsub.publish(EVENTS.MOBILE_USER_UPDATED, formattedUser);

      // Audit log user unblock
      auditLogger.log({
        eventType: AuditEventType.USER_UNLOCKED,
        userType: AuditUserType.ADMIN,
        action: `Unblocked user ${user.username || user.phoneNumber}`,
        entityType: 'MobileUser',
        entityId: userId.toString(),
        entityName: user.username || user.phoneNumber || undefined,
        status: AuditStatus.SUCCESS,
        source: 'admin-panel',
      });

      return formattedUser;
    },

    async deregisterMobileUser(_parent: unknown, args: { userId: string }, context: any) {
      const userId = parseInt(args.userId);

      await guardMobileUserAction(
        ApprovalRequestType.MOBILE_USER_DEREGISTER,
        { userId: args.userId },
        context,
        args.userId
      );

      // Deregister user, delete devices, revoke sessions, and clear credentials
      const [user] = await prisma.$transaction([
        prisma.mobileUser.update({
          where: { id: userId },
          data: {
            isDeregistered: true,
            deregisteredAt: new Date(),
            deregisteredBy: context.adminUserId?.toString() ?? context.adminId?.toString() ?? null,
            isActive: false,
            secretHash: null,
          },
        }),
        prisma.mobileDevice.deleteMany({
          where: { mobileUserId: userId },
        }),
        prisma.deviceSession.updateMany({
          where: {
            mobileUserId: userId,
            isActive: true,
          },
          data: {
            isActive: false,
            revokedAt: new Date(),
            revokedReason: "User deregistered by administrator",
          },
        }),
      ]);

      const formattedUser = {
        id: user.id,
        context: user.context,
        username: user.username,
        phoneNumber: user.phoneNumber,
        customerNumber: user.customerNumber,
        isActive: user.isActive,
        isBlocked: user.isBlocked,
        blockedAt: user.blockedAt?.toISOString() || null,
        blockedBy: user.blockedBy,
        blockReason: user.blockReason,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      };

      pubsub.publish(EVENTS.MOBILE_USER_UPDATED, formattedUser);

      auditLogger.log({
        eventType: AuditEventType.USER_DEREGISTERED,
        userType: AuditUserType.ADMIN,
        action: `Deregistered user ${user.username || user.phoneNumber}`,
        entityType: 'MobileUser',
        entityId: userId.toString(),
        entityName: user.username || user.phoneNumber || undefined,
        status: AuditStatus.SUCCESS,
        source: 'admin-panel',
      });

      return formattedUser;
    },
  },
};
