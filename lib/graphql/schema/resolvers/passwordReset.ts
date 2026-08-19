import { AuditStatus, AuditUserType } from '@/types/enums';
import { prisma } from "@/lib/db/prisma";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { notificationService } from "@/lib/services/notifications";
import { redis } from "@/lib/db/redis";
import { OtpService, OtpPurpose, OtpError } from "@/lib/services/otp-service";
import { updateMobilePasswordWithHistory, PasswordReuseError } from "@/lib/auth/password-history";

const JWT_SECRET = process.env.JWT_SECRET || "change-this-secret";
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

// Transient mapping: resetToken → userId (TTL matches OTP TTL — 5 min)
const RESET_TOKEN_TTL = 5 * 60;
function resetTokenKey(token: string) {
  return `otp:reset_token:${token}`;
}

export const passwordResetResolvers = {
  Mutation: {
    // Step 1: Verify identity then generate + send OTP
    initiatePasswordReset: async (
      _: unknown,
      {
        input,
      }: {
        input: {
          username: string;
          secret: string;
          context: string;
          phoneNumber?: string;
          deviceId: string;
          deviceName?: string;
        };
      }
    ) => {
      try {
        const { username, secret, context, phoneNumber, deviceId, deviceName } = input;

        const user = await prisma.mobileUser.findFirst({
          where: {
            ...(context === "WALLET" ? { phoneNumber: username } : { username }),
            context: context as any,
            isActive: true,
          },
          include: { profile: true },
        });

        if (!user) {
          return { success: false, message: "User not found", resetToken: null, otpSentTo: null };
        }

        // Verify secret (except WALLET context)
        if (context !== "WALLET") {
          if (!user.secretHash) {
            return { success: false, message: "Secret not set for this account", resetToken: null, otpSentTo: null };
          }

          const secretMatch = await bcrypt.compare(secret, user.secretHash);
          if (!secretMatch) {
            await prisma.deviceLoginAttempt.create({
              data: {
                mobileUserId: user.id,
                deviceId,
                attemptType: "PASSWORD_LOGIN",
                status: "FAILED_CREDENTIALS",
                attemptedAt: new Date(),
              },
            });
            return { success: false, message: "Invalid secret", resetToken: null, otpSentTo: null };
          }
        }

        // Generate OTP via OtpService (Redis-backed, 5-min TTL, max 5 attempts)
        const code = await OtpService.generate(OtpPurpose.PASSWORD_RESET, user.id);

        // Store a short-lived resetToken → userId mapping so the client can identify the session
        const resetToken = crypto.randomUUID();
        await redis.set(resetTokenKey(resetToken), String(user.id), "EX", RESET_TOKEN_TTL);

        let delivery;
        try {
          delivery = await notificationService.sendOTP(user, code);
        } catch (e: any) {
          await redis.del(resetTokenKey(resetToken));
          return { success: false, message: e.message, resetToken: null, otpSentTo: null };
        }

        const maskedContacts: string[] = [];
        if (delivery.sms) maskedContacts.push(`***${user.phoneNumber!.slice(-4)}`);
        if (delivery.email) {
          const [local, domain] = (user.profile?.email ?? "").split("@");
          if (local && domain) maskedContacts.push(`${local[0]}***@${domain}`);
        }

        await prisma.deviceLoginAttempt.create({
          data: {
            mobileUserId: user.id,
            deviceId,
            attemptType: "OTP_VERIFY",
            status: "PENDING_VERIFICATION",
            attemptedAt: new Date(),
          },
        });

        return {
          success: true,
          message: `OTP sent to ${maskedContacts.join(" and ")}`,
          resetToken,
          otpSentTo: maskedContacts.join(" and "),
        };
      } catch (error) {
        console.error("Error initiating password reset:", error);
        throw error;
      }
    },

    // Step 2: Verify OTP → returns single-use verifiedToken
    verifyResetOTP: async (
      _: unknown,
      {
        input,
      }: {
        input: {
          resetToken: string;
          otp: string;
          deviceId: string;
        };
      }
    ) => {
      try {
        const { resetToken, otp, deviceId } = input;

        // Resolve userId from resetToken
        const userIdRaw = await redis.get(resetTokenKey(resetToken));
        if (!userIdRaw) {
          return { success: false, message: "Invalid or expired reset token", verifiedToken: null };
        }
        const userId = parseInt(userIdRaw, 10);

        let verifiedToken: string;
        try {
          // Verify OTP — enforces max 5 attempts via OtpService
          verifiedToken = await OtpService.verify(
            OtpPurpose.PASSWORD_RESET,
            userId,
            otp,
            { deviceId }
          );
        } catch (e: any) {
          await prisma.deviceLoginAttempt.create({
            data: {
              mobileUserId: userId,
              deviceId,
              attemptType: "OTP_VERIFY",
              status: "FAILED_OTP",
              attemptedAt: new Date(),
            },
          });
          return { success: false, message: e.message, verifiedToken: null };
        }

        // OTP verified — consume the resetToken mapping
        await redis.del(resetTokenKey(resetToken));

        await prisma.deviceLoginAttempt.create({
          data: {
            mobileUserId: userId,
            deviceId,
            attemptType: "OTP_VERIFY",
            status: "VERIFIED",
            attemptedAt: new Date(),
          },
        });

        return { success: true, message: "OTP verified successfully", verifiedToken };
      } catch (error) {
        console.error("Error verifying reset OTP:", error);
        throw error;
      }
    },

    // Step 3: Complete reset using verifiedToken
    completePasswordReset: async (
      _: unknown,
      {
        input,
      }: {
        input: {
          verifiedToken: string;
          newPassword: string;
          deviceId: string;
        };
      }
    ) => {
      try {
        const { verifiedToken, newPassword, deviceId } = input;

        // Consume the single-use verifiedToken and validate it was for password reset
        let payload: { userId: number; metadata?: Record<string, unknown> };
        try {
          payload = await OtpService.consumeVerifiedToken(
            verifiedToken,
            OtpPurpose.PASSWORD_RESET
          );
        } catch (e: any) {
          return { success: false, message: e.message, token: null };
        }

        const { userId, metadata } = payload;

        // Guard: device must match the one used during OTP verification
        if (metadata?.deviceId && metadata.deviceId !== deviceId) {
          return { success: false, message: "Device mismatch", token: null };
        }

        try {
          await updateMobilePasswordWithHistory(userId, newPassword);
        } catch (e: any) {
          if (e instanceof PasswordReuseError) {
            return { success: false, message: e.message, token: null };
          }
          throw e;
        }

        const user = await prisma.mobileUser.findUnique({
          where: { id: userId },
        });

        if (!user) {
          return { success: false, message: "User not found", token: null };
        }

        // Revoke all existing sessions
        await prisma.deviceSession.updateMany({
          where: { mobileUserId: user.id, isActive: true },
          data: { isActive: false, revokedAt: new Date(), revokedReason: "Password was reset" },
        });

        // Register / update device
        let device = await prisma.mobileDevice.findFirst({
          where: { mobileUserId: user.id, deviceId },
        });

        if (!device) {
          device = await prisma.mobileDevice.create({
            data: { mobileUserId: user.id, deviceId, name: "Reset Device", isActive: true, lastUsedAt: new Date() },
          });
        } else {
          await prisma.mobileDevice.update({
            where: { id: device.id },
            data: { isActive: true, lastUsedAt: new Date() },
          });
        }

        const sessionId = crypto.randomUUID();
        const token = jwt.sign(
          { userId: user.id, username: user.username, phoneNumber: user.phoneNumber, context: user.context, deviceId, sessionId },
          JWT_SECRET,
          { expiresIn: JWT_EXPIRES_IN as any }
        );

        const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

        await prisma.deviceSession.create({
          data: {
            deviceId,
            mobileUserId: user.id,
            tokenHash,
            sessionId,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
            isActive: true,
          },
        });

        await prisma.deviceLoginAttempt.create({
          data: {
            mobileUserId: user.id,
            deviceId,
            attemptType: "PASSWORD_LOGIN",
            status: AuditStatus.SUCCESS,
            attemptedAt: new Date(),
          },
        });

        return { success: true, message: "Password reset successful", token };
      } catch (error) {
        console.error("Error completing password reset:", error);
        throw error;
      }
    },
  },
};
