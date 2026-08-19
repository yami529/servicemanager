import { AuditStatus, AuditUserType } from '@/types/enums';
import { prisma } from "@/lib/db/prisma";
import { redis } from "@/lib/db/redis";
import bcrypt from "bcryptjs";
import jwt, { type Secret, type SignOptions } from "jsonwebtoken";
import crypto from "crypto";
import { notificationService } from "@/lib/services/notifications";
import type { Prisma } from "@prisma/client";
import { GraphQLError } from 'graphql';
import { accountEvents, AccountEvent } from "@/lib/events/account-events";
import { syncUserAccountsOnLogin } from "@/lib/services/background/login-sync";
import { pubsub, EVENTS } from "@/lib/graphql/pubsub";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { ApprovalRequestType } from "@/lib/approval/types";
import { updateMobilePasswordWithHistory, PasswordReuseError } from "@/lib/auth/password-history";

// Creates a login attempt record and notifies any admin subscribers
function createLoginAttempt(args: Parameters<typeof prisma.deviceLoginAttempt.create>[0]) {
  return prisma.deviceLoginAttempt.create(args).then((attempt) => {
    void pubsub.publish(EVENTS.LOGIN_ATTEMPT_RECORDED, {});
    return attempt;
  });
}

type LoginInput = {
  username: string;
  password: string;
  context: string;
  deviceId: string;
  deviceName: string;
  ipAddress?: string;
  location?: string;
  deviceModel?: string;
  deviceOs?: string;
};

// Get JWT secret from environment or use default for development
const JWT_SECRET: Secret =
  process.env.JWT_SECRET || "your-secret-key-change-in-production";
const JWT_EXPIRES_IN: SignOptions["expiresIn"] =
  (process.env.JWT_EXPIRES_IN as SignOptions["expiresIn"]) || "24h";

const MAX_FAILED_LOGIN_ATTEMPTS = 3;

// Helper function to mask contact info
function maskContact(contact: string, method: "SMS" | "EMAIL"): string {
  if (method === "SMS") {
    // +265888123456 → +265***3456
    const match = contact.match(/(\+?\d{1,4})(\d+)(\d{4})/);
    if (match) {
      return `${match[1]}***${match[3]}`;
    }
    return contact;
  } else {
    // john@example.com → j***@example.com
    const [local, domain] = contact.split("@");
    if (local && domain) {
      return `${local[0]}***@${domain}`;
    }
    return contact;
  }
}

function loginFailure(message: string) {
  return {
    success: false,
    message,
    token: null,
    user: null,
    secret: null,
    devicePending: false,
    requiresVerification: false,
  };
}

export const authResolvers = {
  Mutation: {
    async login(_parent: unknown, args: { input: LoginInput }) {
      const {
        username,
        password,
        context,
        deviceId,
        deviceName,
        ipAddress,
        location,
        deviceModel,
        deviceOs,
      } = args.input;

      // 1. Find user by username/phoneNumber and context
      // For WALLET context, use phoneNumber; for others, use username
      const user = await prisma.mobileUser.findFirst({
        where: {
          ...(context === "WALLET"
            ? { phoneNumber: username }
            : { username }),
          context: context as any,
        },
      });

      // Timing attack prevention - always hash even if user not found
      if (!user || !user.passwordHash) {
        // Log failed attempt
        await createLoginAttempt({
          data: {
            username,
            context,
            deviceId,
            deviceName,
            deviceModel,
            deviceOs,
            ipAddress,
            location,
            attemptType: "PASSWORD_LOGIN",
            status: "FAILED_CREDENTIALS",
            failureReason: "Invalid username or password",
            attemptedAt: new Date(),
          },
        });

        await bcrypt.compare(
          password,
          "$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewY5GyYIBL0dKzGK"
        );
        return loginFailure("Invalid credentials");
      }

      // 1b. Check if user is blocked
      if (user.isBlocked) {
        await createLoginAttempt({
          data: {
            mobileUserId: user.id,
            username,
            context,
            deviceId,
            deviceName,
            deviceModel,
            deviceOs,
            ipAddress,
            location,
            attemptType: "PASSWORD_LOGIN",
            status: "FAILED_DEVICE_BLOCKED",
            failureReason: "User account is blocked",
            attemptedAt: new Date(),
          },
        });

        return loginFailure("Your account has been blocked. Please contact support for assistance.");
      }

      // 1c. Check if user is deregistered
      if (user.isDeregistered) {
        await createLoginAttempt({
          data: {
            mobileUserId: user.id,
            username,
            context,
            deviceId,
            deviceName,
            deviceModel,
            deviceOs,
            ipAddress,
            location,
            attemptType: "PASSWORD_LOGIN",
            status: "FAILED_CREDENTIALS",
            failureReason: "User account is deregistered",
            attemptedAt: new Date(),
          },
        });

        return loginFailure("Invalid credentials");
      }

      // 1d. Check if user is inactive
      if (!user.isActive) {
        await createLoginAttempt({
          data: {
            mobileUserId: user.id,
            username,
            context,
            deviceId,
            deviceName,
            deviceModel,
            deviceOs,
            ipAddress,
            location,
            attemptType: "PASSWORD_LOGIN",
            status: "FAILED_CREDENTIALS",
            failureReason: "User account is inactive",
            attemptedAt: new Date(),
          },
        });

        return loginFailure("Invalid credentials");
      }

      // 2. Verify password using bcrypt
      const isValidPassword = await bcrypt.compare(password, user.passwordHash);

      if (!isValidPassword) {
        const newCount = (user.failedLoginAttempts ?? 0) + 1;
        const shouldBlock = newCount >= MAX_FAILED_LOGIN_ATTEMPTS;

        await prisma.mobileUser.update({
          where: { id: user.id },
          data: {
            failedLoginAttempts: newCount,
            ...(shouldBlock
              ? {
                  isBlocked: true,
                  blockedAt: new Date(),
                  blockReason: "Account blocked after too many failed login attempts",
                }
              : {}),
          },
        });

        // Log failed attempt
        await createLoginAttempt({
          data: {
            mobileUserId: user.id,
            username,
            context,
            deviceId,
            deviceName,
            deviceModel,
            deviceOs,
            ipAddress,
            location,
            attemptType: "PASSWORD_LOGIN",
            status: shouldBlock ? "FAILED_DEVICE_BLOCKED" : "FAILED_CREDENTIALS",
            failureReason: shouldBlock
              ? "Account blocked after too many failed login attempts"
              : "Invalid password",
            attemptedAt: new Date(),
          },
        });

        if (shouldBlock) {
          return loginFailure(
            "Your account has been blocked after too many failed login attempts. Please contact support for assistance."
          );
        }

        return loginFailure("Invalid credentials");
      }

      // Successful login — reset failed attempts counter
      await prisma.mobileUser.update({
        where: { id: user.id },
        data: { failedLoginAttempts: 0 },
      });

      // 3. ✅ Password is correct - Check if device exists
      const existingDevice = await prisma.mobileDevice.findFirst({
        where: {
          mobileUserId: user.id,
          deviceId,
        },
      });

      // 3a. Check if device has been denied
      if (existingDevice?.isDenied) {
        await createLoginAttempt({
          data: {
            mobileUserId: user.id,
            username,
            context,
            deviceId,
            deviceName,
            deviceModel,
            deviceOs,
            ipAddress,
            location,
            attemptType: "PASSWORD_LOGIN",
            status: "FAILED_DEVICE_BLOCKED",
            failureReason: "Device has been denied access",
            attemptedAt: new Date(),
          },
        });

        return loginFailure("This device has been denied access. Please contact support if you believe this is an error.");
      }

      if (existingDevice && existingDevice.isActive) {
        // 3a. Known active device — allow login.
        // Generate token before the transaction — CPU-only, no I/O.
        const isTemporal = await redis.get(`RESET_PASSWORD:${user.id}`);
        const sessionId = crypto.randomUUID();
        const token = jwt.sign(
          {
            userId: user.id,
            username: user.username,
            context: user.context,
            phoneNumber: user.phoneNumber,
            deviceId,
            sessionId,
            temporal: isTemporal === "true",
          },
          JWT_SECRET,
          {
            expiresIn: JWT_EXPIRES_IN as any,
            issuer: "service-manager-admin",
            subject: String(user.id),
          }
        );
        const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
        const now = new Date();
        // Use loginCount from the pre-transaction fetch: 0 = first login after approval,
        // so skip revocation to preserve the approving device's session.
        const priorSessions = existingDevice.loginCount;

        await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
          // 1. Update device metadata.
          await tx.mobileDevice.update({
            where: { id: existingDevice.id },
            data: {
              name: deviceName ?? existingDevice.name,
              lastUsedAt: now,
              lastLoginIp: ipAddress,
              loginCount: { increment: 1 },
            },
          });

          // 2. Backfill isPrimary if missing (legacy data guard).
          const primary = await tx.mobileDevice.findFirst({
            where: { mobileUserId: user.id, isPrimary: true, isActive: true },
            select: { id: true },
          });
          if (!primary) {
            await tx.mobileDevice.updateMany({
              where: { mobileUserId: user.id },
              data: { isPrimary: false },
            });
            await tx.mobileDevice.update({
              where: { id: existingDevice.id },
              data: { isPrimary: true },
            });
          }

          // 3. Revoke prior sessions if this is not the first login.
          // priorSessions is derived from existingDevice.loginCount (pre-transaction).
          if (priorSessions > 0) {
            await tx.deviceSession.updateMany({
              where: { mobileUserId: user.id, isActive: true },
              data: { isActive: false, revokedAt: now, revokedReason: "Replaced by new login on another device" },
            });
          }

          // 4. Create the new session.
          await tx.deviceSession.create({
            data: {
              deviceId: existingDevice.deviceId,
              mobileUserId: user.id,
              tokenHash,
              sessionId,
              expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
              ipAddress,
              userAgent: deviceName,
              isActive: true,
            },
          });
        });

        // Audit log is intentionally outside the transaction — a logging failure
        // must not roll back a successful login.
        await createLoginAttempt({
          data: {
            mobileUserId: user.id,
            username,
            context,
            deviceId,
            deviceName,
            ipAddress,
            location,
            attemptType: "PASSWORD_LOGIN",
            status: AuditStatus.SUCCESS,
            attemptedAt: now,
          },
        });

        // Emit USER_LOGIN event for background processing
        accountEvents.emit(AccountEvent.USER_LOGIN, {
          userId: user.id,
          context: user.context as 'MOBILE_BANKING' | 'WALLET',
          metadata: {
            deviceName,
            deviceId,
            location,
            ipAddress,
          },
        });

        // Fire-and-forget background sync — fresh balances arrive via subscription
        if (user.context === 'MOBILE_BANKING') {
          void syncUserAccountsOnLogin(user.id).catch((error) => {
            console.error(`⚠️ Background login sync failed for user ${user.id}:`, error);
          });
        }

        // Fetch accounts from DB immediately without waiting for T24 sync
        const accounts = await prisma.mobileUserAccount.findMany({
          where: { mobileUserId: user.id },
          orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
        });

        const profile = await prisma.mobileUserProfile.findUnique({
          where: { mobileUserId: user.id },
        });



        // Fetch app structure for user's context
        const appStructure = await prisma.appScreen.findMany({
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
        });

        return {
          success: true,
          user: {
            id: user.id,
            context: user.context,
            username: user.username,
            phoneNumber: user.phoneNumber,
            customerNumber: user.customerNumber,
            isActive: user.isActive,
            secretHash: user.secretHash,
            accounts: accounts.map((acc: any) => ({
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
              createdAt: acc.createdAt.toISOString(),
              updatedAt: acc.updatedAt.toISOString(),
            })),
            primaryAccount: accounts.find((acc: any) => acc.isPrimary)
              ? {
                id: accounts.find((acc: any) => acc.isPrimary)!.id,
                accountNumber: accounts.find((acc: any) => acc.isPrimary)!
                  .accountNumber,
                accountName: accounts.find((acc: any) => acc.isPrimary)!
                  .accountName,
                accountType: accounts.find((acc: any) => acc.isPrimary)!
                  .accountType,
                currency: accounts.find((acc: any) => acc.isPrimary)!.currency,
                accountStatus: accounts.find((acc: any) => acc.isPrimary)!
                  .accountStatus,
                holderName: accounts.find((acc: any) => acc.isPrimary)!.holderName,
                nickName: accounts.find((acc: any) => acc.isPrimary)!.nickName,
                balance: accounts
                  .find((acc: any) => acc.isPrimary)!
                  .balance?.toString(),
                workingBalance: accounts
                  .find((acc: any) => acc.isPrimary)!
                  .workingBalance?.toString(),
                frozen: accounts.find((acc: any) => acc.isPrimary)!.frozen ?? false,
                isHidden: accounts.find((acc: any) => acc.isPrimary)!.isHidden ?? false,
                isPrimary: true,
                isActive: accounts.find((acc: any) => acc.isPrimary)!.isActive ?? false,
                createdAt: accounts
                  .find((acc: any) => acc.isPrimary)!
                  .createdAt.toISOString(),
                updatedAt: accounts
                  .find((acc: any) => acc.isPrimary)!
                  .updatedAt.toISOString(),
              }
              : null,
            profile: profile
              ? {
                id: profile.id,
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
              }
              : null,
            createdAt: user.createdAt.toISOString(),
            updatedAt: user.updatedAt.toISOString(),
          },
          token,
          secret: null,
          message: "Login successful",
          devicePending: false,
          requiresVerification: false,
          appStructure: appStructure.map((screen: any) => ({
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
          })),
        };
      }

      // 3b. NEW DEVICE or inactive device - Check if user has any devices
      const hasAnyDevice = await prisma.mobileDevice.count({
        where: { mobileUserId: user.id, isActive: true },
      });

      const isFirstDevice = hasAnyDevice === 0;

      if (isFirstDevice) {
        // First device - Send OTP for verification
        const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
        const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 min
        const verificationToken = crypto.randomUUID();

        const profile = await prisma.mobileUserProfile.findUnique({
          where: { mobileUserId: user.id },
        });

        const userWithProfile = { ...user, profile };

        const maskedContacts: string[] = [];
        const sentToDetails: string[] = [];

        if (user.phoneNumber) {
          maskedContacts.push(maskContact(user.phoneNumber, "SMS"));
          sentToDetails.push(user.phoneNumber);
        }
        if (profile?.email) {
          maskedContacts.push(maskContact(profile.email, "EMAIL"));
          sentToDetails.push(profile.email);
        }

        const maskedContact = maskedContacts.join(" and ");
        const sentTo = sentToDetails.join(", ");

        // Create login attempt with OTP
        await createLoginAttempt({
          data: {
            mobileUserId: user.id,
            username,
            context,
            deviceId,
            deviceName,
            deviceModel,
            deviceOs,
            ipAddress,
            location,
            attemptType: "PASSWORD_LOGIN",
            status: "PENDING_VERIFICATION",
            otpCode,
            otpSentTo: sentTo,
            otpSentAt: new Date(),
            otpExpiresAt,
            verificationToken,
            attemptedAt: new Date(),
          },
        });

        const delivery = await notificationService.sendOTP(userWithProfile, otpCode);

        if (!delivery.delivered) {
          throw new GraphQLError("Failed to deliver verification code. Please contact support.", {
            extensions: { code: "INTERNAL_SERVER_ERROR", http: { status: 500 } },
          });
        }

        const verificationMethod = delivery.sms && delivery.email
          ? "SMS_EMAIL"
          : delivery.sms ? "SMS" : "EMAIL";

        return {
          success: true,
          requiresVerification: true,
          verificationMethod,
          maskedContact,
          verificationToken,
          message: `Verification code sent to ${maskedContact}`,
          devicePending: false,
        };
      }

      // 3c. Second+ device - Check if user allows multi-device sessions
      if (!user.allowMultiSession) {
        // Multi-session disabled - REJECT immediately
        await createLoginAttempt({
          data: {
            mobileUserId: user.id,
            username,
            context,
            deviceId,
            deviceName,
            deviceModel,
            deviceOs,
            ipAddress,
            location,
            attemptType: "PASSWORD_LOGIN",
            status: "FAILED_DEVICE_BLOCKED",
            failureReason: "Multi-device session is disabled for this account",
            attemptedAt: new Date(),
          },
        });

        return loginFailure("Multi-device sessions are disabled. Please enable it from your existing device or contact support.");
      }

      // 3d. Second+ device - Multi-session ENABLED, requires approval from PRIMARY device

      await prisma.$transaction([
        prisma.mobileDevice.upsert({
          where: {
            mobileUserId_deviceId: {
              mobileUserId: user.id,
              deviceId,
            },
          },
          create: {
            mobileUserId: user.id,
            deviceId,
            name: deviceName || "Mobile Device",
            model: deviceModel,
            os: deviceOs,
            isActive: false,
            isPrimary: false,
            lastLoginIp: ipAddress,
            verificationIp: ipAddress,
            verificationLocation: location,
          },
          update: {
            name: deviceName,
            model: deviceModel,
            os: deviceOs,
            isActive: false,
            isPrimary: false,
            lastLoginIp: ipAddress,
          },
        }),
        prisma.deviceLoginAttempt.create({
          data: {
            mobileUserId: user.id,
            username,
            context,
            deviceId,
            deviceName,
            deviceModel,
            deviceOs,
            ipAddress,
            location,
            attemptType: "PASSWORD_LOGIN",
            status: "PENDING_APPROVAL",
            attemptedAt: new Date(),
          },
        }),
      ]);
      void pubsub.publish(EVENTS.LOGIN_ATTEMPT_RECORDED, {});

      // Send notification EXCLUSIVELY to user's PRIMARY device (async, don't block response)
      const { PushNotificationService } = await import("@/lib/services/push-notification");

      // We must await this to ensure the notification is actually sent before the lambda/process potentially freezing/exiting
      try {
        await PushNotificationService.sendNewDeviceLoginAttempt(
          user.id,
          deviceId,
          deviceName || "Unknown Device",
          deviceModel,
          deviceOs,
          location,
          ipAddress
          // primaryOnly removed — now hardcoded in sendNewDeviceLoginAttempt
        );
      } catch (error) {
        console.error("Failed to send new device notification to primary device:", error);
        // Continue with login even if notification fails
      }

      return {
        success: true,
        requiresApproval: true,
        message: "Device pending admin approval",
        devicePending: true,
        requiresVerification: false,
      };
    },

    async resetMobileUserPassword(
      _parent: unknown,
      args: { input: { userId: string; resetMemorableWord?: boolean | null } },
      context: any
    ) {
      const { userId, resetMemorableWord } = args.input;

      const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.MOBILE_USER_PASSWORD_RESET,
        args,
        context.adminUserId?.toString() ?? '',
        context.adminUser?.name ?? null,
        context.adminUser?.email ?? '',
        'MobileUser',
        userId
      );
      if (approvalCheck.approvalRequired) {
        throw new GraphQLError(approvalCheck.message!, {
          extensions: { code: 'APPROVAL_REQUIRED', requestId: approvalCheck.approvalRequest._id.toString() },
        });
      }

      const user = await prisma.mobileUser.findUnique({
        where: { id: Number(userId) },
      });

      if (!user) {
        throw new GraphQLError("User not found", {
          extensions: {
            code: 'NOT_FOUND',
            http: { status: 404 },
          },
        });
      }

      // Generate 6-digit password for wallet users, alphanumeric for others
      const tempPassword = user.context === "WALLET"
        ? Math.floor(100000 + Math.random() * 900000).toString()
        : Math.random().toString(36).slice(-8);

      try {
        await updateMobilePasswordWithHistory(user.id, tempPassword);
      } catch (e: any) {
        if (e instanceof PasswordReuseError) {
          // Randomly generated temp passwords should rarely collide with history.
          // If they do, generate a new one and retry once.
          const fallbackPassword = Math.random().toString(36).slice(-10);
          await updateMobilePasswordWithHistory(user.id, fallbackPassword);
          return {
            success: true,
            tempPassword: fallbackPassword,
            message: "Temporary password generated successfully",
          };
        }
        throw e;
      }

      // Set Redis flag for temporal password
      await redis.set(`RESET_PASSWORD:${user.id}`, "true");

      // Send notifications
      const profile = await prisma.mobileUserProfile.findUnique({
        where: { mobileUserId: user.id },
      });

      await notificationService.sendTempPassword({ ...user, profile }, tempPassword);

      return {
        success: true,
        tempPassword,
        message: "Temporary password generated successfully",
      };
    },
  },
};
