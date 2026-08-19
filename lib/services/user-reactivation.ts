/**
 * User Reactivation Service
 *
 * Reactivates a blocked MobileUser and delivers fresh credentials
 * via SMS/email, mirroring the new-user registration experience.
 */

import { prisma } from "@/lib/db/prisma";
import { redis } from "@/lib/db/redis";
import bcrypt from "bcryptjs";
import { notificationService } from "@/lib/services/notifications";

export interface ReactivationResult {
  success: boolean;
  userId: number;
  tempPassword: string;
  message: string;
}

/**
 * Reactivate a blocked mobile user.
 *
 * @param userId       - The MobileUser ID to reactivate
 * @param performedBy  - Identifier of who/what triggered the reactivation
 * @returns ReactivationResult
 */
export async function reactivateMobileUser(
  userId: number,
  performedBy: string
): Promise<ReactivationResult> {
  const user = await prisma.mobileUser.findUnique({
    where: { id: userId },
    include: { profile: true },
  });

  if (!user) {
    throw new Error(`User not found: ${userId}`);
  }

  if (!user.isBlocked) {
    throw new Error(`User ${userId} is not blocked`);
  }

  // Generate a fresh 6-digit temporary password
  const tempPassword = Math.floor(100000 + Math.random() * 900000).toString();
  const passwordHash = await bcrypt.hash(tempPassword, 12);

  // Reactivate the user and clear the block state
  await prisma.mobileUser.update({
    where: { id: userId },
    data: {
      isActive: true,
      isBlocked: false,
      blockedAt: null,
      blockedBy: null,
      blockReason: null,
      passwordHash,
    },
  });

  // Force password change on first login
  await redis.set(`RESET_PASSWORD:${userId}`, "true");

  const username = user.username ?? user.phoneNumber ?? "User";
  await notificationService.sendWelcome(user, { username, password: tempPassword });

  return {
    success: true,
    userId,
    tempPassword,
    message: "User reactivated successfully",
  };
}
