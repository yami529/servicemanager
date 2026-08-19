import { prisma } from "@/lib/db/prisma";
import type { GraphQLContext } from "@/lib/graphql/context";
import crypto from "crypto";
import { notificationService } from "@/lib/services/notifications";
import { badInput, notFound } from "@/lib/graphql/errors";

function maskContact(contact: string, type: "SMS" | "EMAIL"): string {
    if (type === "EMAIL") {
        const [username, domain] = contact.split("@");
        const maskedUsername =
            username.substring(0, 2) + "***" + username.substring(username.length - 1);
        return `${maskedUsername}@${domain}`;
    } else {
        // SMS
        return contact.substring(0, 3) + "***" + contact.substring(contact.length - 3);
    }
}

export const deviceManagementResolvers = {
    Mutation: {
        async requestPrimaryDeviceOtp(
            _: unknown,
            args: { deviceId: string },
            context: GraphQLContext
        ) {
            const { deviceId } = args;

            // Validate device belongs to user
            const device = await prisma.mobileDevice.findFirst({
                where: {
                    deviceId,
                    mobileUserId: context.userId,
                    isActive: true,
                },
            });

            if (!device) notFound("Device");

            // Check if device is already primary
            if (device.isPrimary) {
                badInput("This device is already set as primary");
            }

            // Get user info for sending OTP
            const user = await prisma.mobileUser.findUnique({
                where: { id: context.userId },
                include: {
                    profile: true,
                },
            });

            if (!user) notFound("User");

            // Generate OTP
            const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
            const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
            const verificationToken = crypto.randomUUID();

            const maskedContacts: string[] = [];
            const sentToDetails: string[] = [];

            if (user.phoneNumber) {
                maskedContacts.push(maskContact(user.phoneNumber, "SMS"));
                sentToDetails.push(user.phoneNumber);
            }
            if (user.profile?.email) {
                maskedContacts.push(maskContact(user.profile.email, "EMAIL"));
                sentToDetails.push(user.profile.email);
            }

            const maskedContact = maskedContacts.join(" and ");
            const sentTo = sentToDetails.join(", ");

            const existingAttempt = await prisma.deviceLoginAttempt.findFirst({
                where: { mobileUserId: context.userId, deviceId },
            });

            await prisma.deviceLoginAttempt.upsert({
                where: { id: existingAttempt?.id || "" },
                create: {
                    mobileUserId: context.userId,
                    deviceId,
                    deviceName: device.name,
                    deviceModel: device.model,
                    deviceOs: device.os,
                    attemptType: "OTP_VERIFY",
                    status: "PENDING_VERIFICATION",
                    otpCode,
                    otpSentTo: sentTo,
                    otpSentAt: new Date(),
                    otpExpiresAt,
                    verificationToken,
                    otpAttempts: 0,
                },
                update: {
                    otpCode,
                    otpSentTo: sentTo,
                    otpSentAt: new Date(),
                    otpExpiresAt,
                    verificationToken,
                    otpAttempts: 0,
                    status: "PENDING_VERIFICATION",
                },
            });

            const delivery = await notificationService.sendOTP(user, otpCode);

            const verificationMethod = delivery.sms && delivery.email
                ? "SMS_EMAIL"
                : delivery.sms ? "SMS" : "EMAIL";

            return {
                success: true,
                verificationToken,
                maskedContact,
                verificationMethod,
            };
        },

        async setPrimaryDevice(
            _: unknown,
            args: {
                deviceId: string;
                otpCode: string;
                verificationToken: string;
            },
            context: GraphQLContext
        ) {
            const { deviceId, otpCode, verificationToken } = args;

            // Find OTP attempt record
            const attempt = await prisma.deviceLoginAttempt.findFirst({
                where: {
                    mobileUserId: context.userId,
                    deviceId,
                    verificationToken,
                    attemptType: "OTP_VERIFY",
                },
            });

            if (!attempt) badInput("Invalid verification session");

            // Check expiry
            if (attempt.otpExpiresAt && new Date() > attempt.otpExpiresAt) {
                await prisma.deviceLoginAttempt.update({
                    where: { id: attempt.id },
                    data: { status: "EXPIRED" },
                });
                badInput("Verification code expired. Please request a new code.");
            }

            // Check max attempts
            if (attempt.otpAttempts >= 5) {
                badInput("Too many failed attempts. Please request a new code.");
            }

            // Verify OTP
            if (attempt.otpCode !== otpCode) {
                await prisma.deviceLoginAttempt.update({
                    where: { id: attempt.id },
                    data: {
                        otpAttempts: { increment: 1 },
                        status: "FAILED_OTP",
                    },
                });
                badInput("Invalid verification code");
            }

            // OTP verified - proceed with setting primary device
            const updatedDevice = await prisma.$transaction(async (tx: any) => {
                // Set all user's devices to non-primary
                await tx.mobileDevice.updateMany({
                    where: { mobileUserId: context.userId },
                    data: { isPrimary: false },
                });

                // Set the specified device as primary
                const updated = await tx.mobileDevice.updateMany({
                    where: {
                        mobileUserId: context.userId,
                        deviceId,
                    },
                    data: { isPrimary: true },
                });

                // Mark attempt as verified
                await tx.deviceLoginAttempt.update({
                    where: { id: attempt.id },
                    data: {
                        status: "VERIFIED",
                        otpVerifiedAt: new Date(),
                    },
                });

                return updated;
            });

            // Fetch and return the updated device
            const device = await prisma.mobileDevice.findFirst({
                where: {
                    mobileUserId: context.userId,
                    deviceId,
                },
            });

            return device!;
        },
    },
};
