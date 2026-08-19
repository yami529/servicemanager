import type { GraphQLContext } from "@/lib/graphql/context";
import { pubsub, EVENTS } from "@/lib/graphql/pubsub";
import { GraphQLError } from 'graphql';
import { prisma } from "@/lib/db/prisma";
import {
  NotificationType,
  NotificationPriority
} from '@/types/enums';
import { statementResolvers } from "./statement";
import { checkbookResolvers } from "./checkbook";
import { passwordResolvers } from "./password";
import { mobileTicketsResolvers } from "./mobileTickets";
import { getMobileCategoryFilter } from "@/lib/graphql/account-category-filter";

export const mobileResolvers = {
  Query: {
    // Get current user (me)
    async me(_: unknown, __: unknown, context: GraphQLContext) {
      const user = await prisma.mobileUser.findUnique({
        where: { id: context.userId! },
      });

      if (!user) {
        throw new GraphQLError('User not found', {
          extensions: {
            code: 'NOT_FOUND',
            http: { status: 404 },
          },
        });
      }

      return {
        ...user,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      };
    },

    // Get current user's devices
    async myDevices(_: unknown, __: unknown, context: GraphQLContext) {
      const devices = await prisma.mobileDevice.findMany({
        where: {
          mobileUserId: context.userId!,
          isDenied: false  // Don't show denied devices
        },
        orderBy: { lastUsedAt: "desc" },
      });

      // Get active sessions per device
      const sessions = await prisma.deviceSession.findMany({
        where: {
          mobileUserId: context.userId!,
          isActive: true,
        },
      });

      // Group sessions by device
      const sessionsByDevice = sessions.reduce(
        (acc: Record<string, any[]>, session: any) => {
          if (!acc[session.deviceId]) acc[session.deviceId] = [];
          acc[session.deviceId].push(session);
          return acc;
        },
        {} as Record<string, any[]>
      );

      return devices.map((device: any) => ({
        id: device.id,
        deviceId: device.deviceId,
        name: device.name,
        model: device.model,
        os: device.os,
        isActive: device.isActive,
        isPrimary: device.isPrimary,
        isCurrent: device.deviceId === context.deviceId,
        isDenied: device.isDenied,
        pushEnabled: device.pushEnabled,
        lastUsedAt: device.lastUsedAt?.toISOString(),
        credentialId: device.credentialId,
        createdAt: device.createdAt.toISOString(),
        updatedAt: device.updatedAt.toISOString(),
        activeSessions: (sessionsByDevice[device.deviceId] || []).map((s: any) => ({
          id: s.id,
          deviceId: s.deviceId,
          lastActivityAt: s.lastActivityAt.toISOString(),
          createdAt: s.createdAt.toISOString(),
          expiresAt: s.expiresAt.toISOString(),
          ipAddress: s.ipAddress,
          isActive: s.isActive,
          isCurrent: s.sessionId === context.sessionId,
        })),
      }));
    },

    // Get single device details
    async myDevice(_: unknown, { deviceId }: { deviceId: string }, context: GraphQLContext) {
      const device = await prisma.mobileDevice.findFirst({
        where: {
          deviceId: deviceId,
          mobileUserId: context.userId!,
          isDenied: false  // Don't show denied devices
        },
      });

      if (!device) {
        throw new GraphQLError('Device not found', {
          extensions: {
            code: 'NOT_FOUND',
            http: { status: 404 },
          },
        });
      }

      // Get active sessions for this device
      const sessions = await prisma.deviceSession.findMany({
        where: {
          deviceId: device.deviceId,
          mobileUserId: context.userId!,
          isActive: true,
        },
        orderBy: { lastActivityAt: 'desc' },
      });

      return {
        id: device.id,
        deviceId: device.deviceId,
        name: device.name,
        model: device.model,
        os: device.os,
        isActive: device.isActive,
        isPrimary: device.isPrimary,
        isCurrent: device.deviceId === context.deviceId,
        isDenied: device.isDenied,
        pushEnabled: device.pushEnabled,
        lastUsedAt: device.lastUsedAt?.toISOString(),
        credentialId: device.credentialId,
        createdAt: device.createdAt.toISOString(),
        updatedAt: device.updatedAt.toISOString(),
        loginCount: device.loginCount || 0,
        lastLoginIp: device.lastLoginIp,
        activeSessions: sessions.map((s: any) => ({
          id: s.id,
          deviceId: s.deviceId,
          lastActivityAt: s.lastActivityAt.toISOString(),
          createdAt: s.createdAt.toISOString(),
          expiresAt: s.expiresAt.toISOString(),
          ipAddress: s.ipAddress,
          isActive: s.isActive,
          isCurrent: s.sessionId === context.sessionId,
        })),
      };
    },


    // Get current user's profile
    async myProfile(_: unknown, __: unknown, context: GraphQLContext) {
      const profile = await prisma.mobileUserProfile.findUnique({
        where: { mobileUserId: context.userId! },
      });

      if (!profile) {
        return null;
      }

      return {
        ...profile,
        createdAt: profile.createdAt.toISOString(),
        updatedAt: profile.updatedAt.toISOString(),
      };
    },

    // Get current user's accounts
    async myAccounts(_: unknown, __: unknown, context: GraphQLContext) {
      const accounts = await prisma.mobileUserAccount.findMany({
        where: {
          mobileUserId: context.userId!,
          ...await getMobileCategoryFilter(),
        },
        orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
      });

      return accounts.map((acc: any) => ({
        id: acc.id,
        accountNumber: acc.accountNumber,
        accountName: acc.accountName,
        accountType: acc.accountType,
        currency: acc.currency,
        categoryId: acc.categoryId,
        categoryName: acc.categoryName,
        accountStatus: acc.accountStatus,
        holderName: acc.holderName,
        nickName: acc.nickName,
        balance: acc.balance?.toString(),
        workingBalance: acc.workingBalance?.toString(),
        frozen: acc.frozen ?? false,
        isHidden: acc.isHidden ?? false,
        isPrimary: acc.isPrimary ?? false,
        isActive: acc.isActive ?? false,
        qrPayload: acc.qrPayload ?? null,
        createdAt: acc.createdAt.toISOString(),
        updatedAt: acc.updatedAt.toISOString(),
      }));
    },

    // Get primary account
    async myPrimaryAccount(_: unknown, __: unknown, context: GraphQLContext) {
      const account = await prisma.mobileUserAccount.findFirst({
        where: {
          mobileUserId: context.userId!,
          isPrimary: true,
          ...await getMobileCategoryFilter(),
        },
      });

      if (!account) {
        return null;
      }

      return {
        id: account.id,
        accountNumber: account.accountNumber,
        accountName: account.accountName,
        accountType: account.accountType,
        currency: account.currency,
        accountStatus: account.accountStatus,
        holderName: account.holderName,
        nickName: account.nickName,
        balance: account.balance?.toString(),
        frozen: account.frozen ?? false,
        isHidden: account.isHidden ?? false,
        isPrimary: account.isPrimary ?? false,
        isActive: account.isActive ?? false,
        qrPayload: account.qrPayload ?? null,
        createdAt: account.createdAt.toISOString(),
        updatedAt: account.updatedAt.toISOString(),
      };
    },

    // Get current user's active sessions
    async mySessions(_: unknown, __: unknown, context: GraphQLContext) {
      const sessions = await prisma.deviceSession.findMany({
        where: {
          mobileUserId: context.userId!,
          isActive: true,
        },
        orderBy: { lastActivityAt: "desc" },
      });

      return sessions.map((session: any) => ({
        id: session.id,
        deviceId: session.deviceId,
        lastActivityAt: session.lastActivityAt.toISOString(),
        createdAt: session.createdAt.toISOString(),
        expiresAt: session.expiresAt.toISOString(),
        ipAddress: session.ipAddress,
        isActive: session.isActive,
        isCurrent: session.sessionId === context.sessionId,
      }));
    },

    // Get current user's beneficiaries
    async myBeneficiaries(
      _: unknown,
      args: { type?: string },
      context: GraphQLContext
    ) {
      const where: any = { userId: context.mobileUser!.id };
      if (args.type && args.type.toUpperCase() !== 'ALL') {
        if (args.type === "BANK") {
          where.beneficiaryType = {
            in: ["FDH_BANK", "EXTERNAL_BANK"],
          };
        } else if (args.type === "WALLET") {
          where.beneficiaryType = {
            in: ["FDH_WALLET", "EXTERNAL_WALLET"],
          };
        } else if (args.type === "BILL") {
          // Biller types are fully dynamic (admin-managed via the Biller
          // table), so the filter must read from it directly instead of a
          // hardcoded list that drifts out of sync as billers are added/removed.
          const billers = await prisma.biller.findMany({ select: { slug: true } });
          where.beneficiaryType = {
            in: billers.map((b) => b.slug),
          };
        } else {
          where.beneficiaryType = args.type;
        }
      }

      const beneficiaries = await prisma.beneficiary.findMany({
        where,
        include: { user: true },
        orderBy: { createdAt: "desc" },
      });


      return beneficiaries.map((b: any) => ({
        id: b.id.toString(),
        userId: b.userId,
        name: b.name,
        beneficiaryType: b.beneficiaryType,
        accountNumber: b.accountNumber,
        externalBankType: b.externalBankType,
        externalBankId: b.externalBankId,
        description: b.description,
        isActive: b.isActive,
        createdAt: b.createdAt.toISOString(),
        updatedAt: b.updatedAt.toISOString(),
        user: b.user ? {
          ...b.user,
          id: b.user.id.toString(),
          createdAt: b.user.createdAt.toISOString(),
          updatedAt: b.user.updatedAt.toISOString(),
        } : null,
      }));
    },

    // Get current user's notification settings
    async myNotificationSettings(_: unknown, __: unknown, context: GraphQLContext) {
      const user = await prisma.mobileUser.findUnique({
        where: { id: context.userId! },
        select: {
          smsNotifications: true,
          emailNotifications: true,
          pushNotifications: true,
        },
      });

      if (!user) {
        throw new GraphQLError('User not found', {
          extensions: {
            code: 'NOT_FOUND',
            http: { status: 404 },
          },
        });
      }

      return user;
    },

    // Get all active branch locations
    async activeBranchLocations(_: unknown, __: unknown, context: GraphQLContext) {
      const locations = await prisma.branchLocation.findMany({
        where: { isActive: true },
        orderBy: { name: "asc" },
      });

      return locations.map((location: any) => ({
        ...location,
        createdAt: location.createdAt.toISOString(),
        updatedAt: location.updatedAt.toISOString(),
      }));
    },

    ...mobileTicketsResolvers.Query,
  },

  Mutation: {
    // Update profile
    async updateMyProfile(
      _: unknown,
      { input }: { input: any },
      context: GraphQLContext
    ) {
      const profile = await prisma.mobileUserProfile.upsert({
        where: { mobileUserId: context.userId! },
        update: {
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email,
          phone: input.phone,
          secondaryPhone: input.secondaryPhone,
          address: input.address,
          city: input.city,
          country: input.country,
          zip: input.zip,
          profileImageUrl: input.profileImageUrl,
        },
        create: {
          mobileUserId: context.userId!,
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email,
          phone: input.phone,
          secondaryPhone: input.secondaryPhone,
          address: input.address,
          city: input.city,
          country: input.country,
          zip: input.zip,
          profileImageUrl: input.profileImageUrl,
        },

      });

      // TODO: Push updated profile details to T24 when changed from the mobile app.
      // This includes firstName, lastName, email, secondaryPhone, address, city, country, zip.

      return {
        ...profile,
        createdAt: profile.createdAt.toISOString(),
        updatedAt: profile.updatedAt.toISOString(),
      };
    },

    async updateMyNotificationSettings(
      _: unknown,
      { input }: { input: { smsNotifications?: boolean; emailNotifications?: boolean; pushNotifications?: boolean } },
      context: GraphQLContext
    ) {
      const updated = await prisma.mobileUser.update({
        where: { id: context.userId! },
        data: {
          ...(input.smsNotifications !== undefined && {
            smsNotifications: input.smsNotifications,
          }),
          ...(input.emailNotifications !== undefined && {
            emailNotifications: input.emailNotifications,
          }),
          ...(input.pushNotifications !== undefined && {
            pushNotifications: input.pushNotifications,
          }),
        },
        select: {
          smsNotifications: true,
          emailNotifications: true,
          pushNotifications: true,
        },
      });

      return {
        smsNotifications: updated.smsNotifications,
        emailNotifications: updated.emailNotifications,
        pushNotifications: updated.pushNotifications,
      };
    },

    // Toggle multi-device session setting
    async toggleMultiDeviceSession(
      _: unknown,
      { enabled }: { enabled: boolean },
      context: GraphQLContext
    ) {
      await prisma.mobileUser.update({
        where: { id: context.userId! },
        data: { allowMultiSession: enabled },
      });

      return true;
    },

    // Revoke a device (cannot revoke current device)
    async revokeMyDevice(
      _: unknown,
      { deviceId }: { deviceId: string },
      context: GraphQLContext
    ) {
      if (deviceId === context.deviceId) {
        throw new GraphQLError("Cannot revoke current device. Use logout instead.", {
          extensions: {
            code: 'OPERATION_NOT_ALLOWED',
            http: { status: 400 },
          },
        });
      }

      // Verify device belongs to user
      const device = await prisma.mobileDevice.findFirst({
        where: {
          mobileUserId: context.userId!,
          deviceId: deviceId,
        },
      });

      if (!device) {
        throw new GraphQLError('Device not found', {
          extensions: {
            code: 'NOT_FOUND',
            http: { status: 404 },
          },
        });
      }

      // Prevent a secondary device from revoking the primary device.
      // Removing the only approver would lock the account for future device additions.
      if (device.isPrimary) {
        const callerIsPrimary = await prisma.mobileDevice.findFirst({
          where: {
            mobileUserId: context.userId!,
            deviceId: context.deviceId!,
            isPrimary: true,
            isActive: true,
          },
          select: { id: true },
        });

        if (!callerIsPrimary) {
          throw new GraphQLError('Only the primary device can remove the primary device.', {
            extensions: { code: 'FORBIDDEN', http: { status: 403 } },
          });
        }
      }

      // Revoke device and all its sessions
      await prisma.$transaction([
        prisma.mobileDevice.update({
          where: { id: device.id },
          data: { isActive: false },
        }),
        prisma.deviceSession.updateMany({
          where: {
            mobileUserId: context.userId!,
            deviceId: deviceId,
            isActive: true,
          },
          data: {
            isActive: false,
            revokedAt: new Date(),
            revokedReason: "Device revoked by user",
          },
        }),
      ]);

      return true;
    },

    async disableMyDevice(
      _: unknown,
      { deviceId }: { deviceId: string },
      context: GraphQLContext
    ) {
      if (deviceId === context.deviceId) {
        throw new GraphQLError('Cannot disable your current device. Use logout instead.', {
          extensions: { code: 'OPERATION_NOT_ALLOWED', http: { status: 400 } },
        });
      }

      const device = await prisma.mobileDevice.findFirst({
        where: { mobileUserId: context.mobileUser!.id, deviceId },
      });

      if (!device) {
        throw new GraphQLError('Device not found', {
          extensions: { code: 'NOT_FOUND', http: { status: 404 } },
        });
      }

      await prisma.$transaction(async (tx: any) => {
        // isPrimary is intentionally preserved — if re-enabled, the device resumes its primary role.
        await tx.mobileDevice.update({
          where: { id: device.id },
          data: { isActive: false },
        });
        await tx.deviceSession.updateMany({
          where: { mobileUserId: context.mobileUser!.id, deviceId, isActive: true },
          data: { isActive: false, revokedAt: new Date(), revokedReason: "Device disabled by user" },
        });
      });

      return true;
    },

    async enableMyDevice(
      _: unknown,
      { deviceId }: { deviceId: string },
      context: GraphQLContext
    ) {
      const device = await prisma.mobileDevice.findFirst({
        where: { mobileUserId: context.mobileUser!.id, deviceId },
      });

      if (!device) {
        throw new GraphQLError('Device not found', {
          extensions: { code: 'NOT_FOUND', http: { status: 404 } },
        });
      }

      if (device.isDenied) {
        throw new GraphQLError('This device has been denied access and cannot be re-enabled. Contact support.', {
          extensions: { code: 'OPERATION_NOT_ALLOWED', http: { status: 403 } },
        });
      }

      await prisma.mobileDevice.update({
        where: { id: device.id },
        data: { isActive: true },
      });

      return true;
    },

    // Rename device
    async renameMyDevice(
      _: unknown,
      { deviceId, name }: { deviceId: string; name: string },
      context: GraphQLContext
    ) {
      const device = await prisma.mobileDevice.findFirst({
        where: {
          mobileUserId: context.userId!,
          deviceId: deviceId,
        },
      });

      if (!device) {
        throw new GraphQLError('Device not found', {
          extensions: {
            code: 'NOT_FOUND',
            http: { status: 404 },
          },
        });
      }

      const updated = await prisma.mobileDevice.update({
        where: { id: device.id },
        data: { name },
      });

      return {
        id: updated.id,
        deviceId: updated.deviceId,
        name: updated.name,
        model: updated.model,
        os: updated.os,
        isActive: updated.isActive,
        isPrimary: updated.isPrimary,
        isCurrent: updated.deviceId === context.deviceId,
        lastUsedAt: updated.lastUsedAt?.toISOString(),
        createdAt: updated.createdAt.toISOString(),
        activeSessions: [],
      };
    },

    // Revoke a specific session
    async revokeMySession(
      _: unknown,
      { sessionId }: { sessionId: string },
      context: GraphQLContext
    ) {
      if (sessionId === context.sessionId) {
        throw new GraphQLError("Cannot revoke current session. Use logout instead.", {
          extensions: {
            code: 'OPERATION_NOT_ALLOWED',
            http: { status: 400 },
          },
        });
      }

      const session = await prisma.deviceSession.findFirst({
        where: {
          mobileUserId: context.mobileUser!.id,
          sessionId: sessionId,
          isActive: true,
        },
      });

      if (!session) {
        throw new GraphQLError('Session not found', {
          extensions: {
            code: 'NOT_FOUND',
            http: { status: 404 },
          },
        });
      }

      await prisma.deviceSession.update({
        where: { id: session.id },
        data: {
          isActive: false,
          revokedAt: new Date(),
          revokedReason: "Session revoked by user",
        },
      });

      return true;
    },

    // Revoke all other sessions (keep current)
    async revokeAllMyOtherSessions(
      _: unknown,
      __: unknown,
      context: GraphQLContext
    ) {
      const result = await prisma.deviceSession.updateMany({
        where: {
          mobileUserId: context.mobileUser!.id,
          sessionId: { not: context.sessionId },
          isActive: true,
        },
        data: {
          isActive: false,
          revokedAt: new Date(),
          revokedReason: "All other sessions revoked by user",
        },
      });

      return {
        success: true,
        message: `Revoked ${result.count} other session(s)`,
      };
    },

    /**
     * Approve a pending device (user self-approval)
     */
    async approveMyDevice(
      _: unknown,
      { deviceId }: { deviceId: string },
      context: GraphQLContext
    ) {
      // Only the primary device may approve other devices.
      const callerDevice = await prisma.mobileDevice.findFirst({
        where: {
          mobileUserId: context.mobileUser!.id,
          deviceId: context.deviceId!,
          isPrimary: true,
          isActive: true,
        },
        select: { id: true },
      });

      if (!callerDevice) {
        throw new GraphQLError('Only the primary device can approve new devices.', {
          extensions: { code: 'FORBIDDEN', http: { status: 403 } },
        });
      }

      // Verify device belongs to this user and is pending
      const device = await prisma.mobileDevice.findFirst({
        where: {
          deviceId: deviceId,
          mobileUserId: context.mobileUser!.id,
          isActive: false, // Must be pending
          isDenied: false,
        },
      });

      if (!device) {
        throw new GraphQLError('Pending device not found or already approved', {
          extensions: {
            code: 'NOT_FOUND',
            http: { status: 404 },
          },
        });
      }

      // Approve the device
      const mobileUserId = context.mobileUser!.id;
      await prisma.$transaction(async (tx: any) => {
        await tx.mobileDevice.update({
          where: { id: device.id },
          data: { isActive: true, verifiedVia: "USER_APPROVAL" },
        });

        // Ensure user has a primary device
        const primary = await tx.mobileDevice.findFirst({
          where: { mobileUserId: mobileUserId, isPrimary: true, isActive: true },
          select: { id: true },
        });
        if (!primary) {
          throw new GraphQLError('No primary device found. Please contact support.', {
            extensions: { code: 'INTERNAL_SERVER_ERROR', http: { status: 500 } },
          });
        }
      });

      // Send notification to the newly approved device (if it has FCM token)
      const { PushNotificationService } = await import("@/lib/services/push-notification");
      PushNotificationService.send({
        userId: mobileUserId,
        type: "DEVICE_APPROVED" as any,
        priority: NotificationPriority.HIGH,
        title: "Device Approved",
        body: `Your device "${device.name || 'Mobile Device'}" has been approved and is now active`,
        actionUrl: '/security/devices',
        actionData: { deviceId: device.deviceId },
        deviceId: device.deviceId,
      }).catch((error) => {
        console.error("Failed to send device approval notification:", error);
      });

      // Publish real-time update for GraphQL Subscription
      pubsub.publish(`${EVENTS.DEVICE_APPROVAL_STATUS}:${device.deviceId}`, {
        deviceApprovalStatus: {
          deviceId: device.deviceId,
          status: "APPROVED",
          message: "Your device has been approved.",
        }
      });

      return true;
    },

    /**
     * Deny a pending device (user self-denial)
     */
    async denyMyDevice(
      _: unknown,
      { deviceId }: { deviceId: string },
      context: GraphQLContext
    ) {
      // Verify device belongs to this user and is pending
      const device = await prisma.mobileDevice.findFirst({
        where: {
          deviceId: deviceId,
          mobileUserId: context.mobileUser!.id,
          isActive: false,
        },
      });

      if (!device) {
        throw new GraphQLError('Pending device not found', {
          extensions: {
            code: 'NOT_FOUND',
            http: { status: 404 },
          },
        });
      }

      // Send notification to the denied device (async)
      const { PushNotificationService } = await import("@/lib/services/push-notification");
      PushNotificationService.send({
        userId: context.mobileUser!.id,
        type: "DEVICE_DENIED",
        priority: "HIGH",
        title: "Access Denied",
        body: `Access for device "${device.name || 'Mobile Device'}" was denied`,
        actionUrl: '/security/devices',
        actionData: { deviceId: device.deviceId },
        deviceId: device.deviceId,
      }).catch((error) => {
        console.error("Failed to send device denial notification:", error);
      });

      // Publish real-time update for GraphQL Subscription
      pubsub.publish(`${EVENTS.DEVICE_APPROVAL_STATUS}:${device.deviceId}`, {
        deviceApprovalStatus: {
          deviceId: device.deviceId,
          status: "DENIED",
          message: "Your login request was denied.",
        }
      });

      // Mark device as denied instead of deleting
      await prisma.mobileDevice.update({
        where: { id: device.id },
        data: {
          isDenied: true,
          deniedAt: new Date(),
          isActive: false
        },
      });

      return true;
    },

    // Statement request mutation
    ...statementResolvers.Mutation,

    // Checkbook request mutation
    ...checkbookResolvers.Mutation,

    // Password verification mutation
    ...passwordResolvers.Mutation,

    // Ticket mutations
    ...mobileTicketsResolvers.Mutation,
  },
};
