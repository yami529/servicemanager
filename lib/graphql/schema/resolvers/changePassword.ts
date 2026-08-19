import { prisma } from "@/lib/db/prisma";
import { redis } from "@/lib/db/redis";
import bcrypt from "bcryptjs";
import { OtpService, OtpPurpose, OtpError } from "@/lib/services/otp-service";
import { updateMobilePasswordWithHistory, PasswordReuseError } from "@/lib/auth/password-history";

export const changePasswordResolvers = {
    Mutation: {
        changePassword: async (
            _: unknown,
            {
                input,
            }: {
                input: {
                    oldPassword: string;
                    newPassword: string;
                    confirmPassword: string;
                    verifiedToken: string;
                };
            },
            context: any
        ) => {
            try {
                const userId = context.userId;

                const { oldPassword, newPassword, confirmPassword, verifiedToken } = input;

                if (newPassword !== confirmPassword) {
                    return { success: false, message: "New passwords do not match" };
                }

                if (newPassword.length < 6) {
                    return { success: false, message: "Password must be at least 6 characters long" };
                }

                const user = await prisma.mobileUser.findUnique({ where: { id: userId } });

                if (!user || !user.passwordHash) {
                    return { success: false, message: "User not found or password not set" };
                }

                // Verify old password
                const oldPasswordMatch = await bcrypt.compare(oldPassword, user.passwordHash);
                if (!oldPasswordMatch) {
                    return { success: false, message: "Current password is incorrect" };
                }

                // Consume the single-use verifiedToken issued after verifyOtp(purpose: PASSWORD_CHANGE)
                try {
                    await OtpService.consumeVerifiedToken(verifiedToken, OtpPurpose.PASSWORD_CHANGE);
                } catch (e: any) {
                    return { success: false, message: e.message };
                }

                try {
                    await updateMobilePasswordWithHistory(userId, newPassword);
                } catch (e: any) {
                    if (e instanceof PasswordReuseError) {
                        return { success: false, message: e.message };
                    }
                    throw e;
                }

                await redis.del(`RESET_PASSWORD:${userId}`);

                await prisma.deviceSession.updateMany({
                    where: {
                        mobileUserId: userId,
                        isActive: true,
                        sessionId: { not: context.sessionId },
                    },
                    data: { isActive: false, revokedAt: new Date(), revokedReason: "Password was changed" },
                });

                return { success: true, message: "Password changed successfully" };
            } catch (error) {
                console.error("Error changing password:", error);
                throw error;
            }
        },
    },
};
