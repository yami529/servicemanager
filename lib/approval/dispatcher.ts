/**
 * Multi-Approval System — Execution Dispatcher
 *
 * Maps each ApprovalRequestType to its actual execution logic.
 * Called only after a request has received all required approvals.
 *
 * Each dispatcher receives the payload and must return the result
 * of the actual database mutation.
 */

import { prisma } from "@/lib/db/prisma";
import { redis } from "@/lib/db/redis";
import bcrypt from "bcryptjs";
import { notificationService } from "@/lib/services/notifications";
import { jobWorker } from "@/lib/services/background/job-worker";
import { createAdminUserWithSetup } from "@/lib/services/admin-user-service";
import { MerchantService } from "@/lib/services/merchant-service";
import { createAdminRegistrationRequest, type CreateAdminRegistrationInput } from "@/lib/services/admin-registration-service";
import { processRegistrationValidation } from "@/lib/services/registration-approval-service";
import { reactivateMobileUser } from "@/lib/services/user-reactivation";
import { BillerCacheService } from "@/lib/services/billers/biller-cache-service";
import { ExternalBankType, NotificationType } from "@prisma/client";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { getRegionCurrency } from "@/lib/config/region-config";
import { validateDashboardWidgetKeys } from "@/lib/dashboard/widget-catalog";
import { invalidateDashboardWidgetsCacheForRole } from "@/lib/dashboard/widgets-cache";
import {
  ApprovalRequestType,
  type ApprovalRequest,
} from "./types";

export type DispatcherFunction = (payload: unknown) => Promise<unknown>;

/**
 * Registry of dispatchers for each approval type.
 * Add new dispatchers as features are integrated.
 */
const dispatchers: Partial<Record<ApprovalRequestType, DispatcherFunction>> = {};

/**
 * Register a dispatcher for an approval type.
 */
export function registerDispatcher(
  type: ApprovalRequestType,
  fn: DispatcherFunction
): void {
  dispatchers[type] = fn;
}

/**
 * Execute the dispatcher for a fully-approved request.
 */
export async function executeApprovalRequest(
  request: ApprovalRequest
): Promise<unknown> {
  const dispatcher = dispatchers[request.type];

  if (!dispatcher) {
    throw new Error(
      `No dispatcher registered for approval type: ${request.type}. ` +
      `Please register one using registerDispatcher("${request.type}", fn).`
    );
  }

  return dispatcher(request.payload);
}

/**
 * Check if a dispatcher is registered for a given type.
 */
export function hasDispatcher(type: ApprovalRequestType): boolean {
  return type in dispatchers;
}

// ===========================================================================
// Built-in Dispatchers
// ===========================================================================

// ---------------------------------------------------------------------------
// Admin User CRUD
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.ADMIN_USER_CREATE, async (payload) => {
  const { input } = payload as { input: { email: string; name: string; roleId: number } };
  const result = await createAdminUserWithSetup(input);
  if (!result.success) {
    throw new Error(result.message);
  }
  return result;
});

registerDispatcher(ApprovalRequestType.THIRD_PARTY_ADMIN_USER_CREATE, async (payload) => {
  const { input } = payload as { input: { email: string; name: string; roleId: number } };
  const result = await createAdminUserWithSetup(input);
  if (!result.success) {
    throw new Error(result.message);
  }
  return result;
});

registerDispatcher(ApprovalRequestType.THIRD_PARTY_USER_REACTIVATE, async (payload) => {
  const { userIds, userId, performedBy } = payload as { userIds?: string[]; userId?: string; performedBy?: string };
  const ids = userIds ?? (userId ? [userId] : []);
  const results = [];
  for (const id of ids) {
    results.push(await reactivateMobileUser(parseInt(id), performedBy ?? "system"));
  }
  return { count: results.length, userIds: results.map((r) => r.userId) };
});

registerDispatcher(ApprovalRequestType.ADMIN_USER_UPDATE, async (payload) => {
  const { id, input } = payload as { id: string; input: Record<string, unknown> };
  return prisma.adminWebUser.update({ where: { id: parseInt(id) }, data: input as any });
});

registerDispatcher(ApprovalRequestType.ADMIN_USER_DELETE, async (payload) => {
  const { id } = payload as { id: string };
  return prisma.adminWebUser.delete({ where: { id: parseInt(id) } });
});

registerDispatcher(ApprovalRequestType.ADMIN_USER_BRANCH_ASSIGN, async (payload) => {
  const { userId, branchIds } = payload as { userId: string; branchIds: string[] };
  return prisma.adminWebUser.update({
    where: { id: parseInt(userId, 10) },
    data: { branches: { set: branchIds.map((id) => ({ id })) } },
    include: { branches: true },
  });
});

registerDispatcher(ApprovalRequestType.ADMIN_USER_UNLOCK, async (payload) => {
  const { id } = payload as { id: string };
  return prisma.adminWebUser.update({
    where: { id: parseInt(id, 10) },
    data: { failedLoginAttempts: 0, lockedAt: null },
  });
});

registerDispatcher(ApprovalRequestType.BRANCH_ADMIN_ASSIGN, async (payload) => {
  const { branchId, userId } = payload as { branchId: string; userId: string };
  return prisma.branchLocation.update({
    where: { id: branchId },
    data: { admins: { connect: { id: parseInt(userId, 10) } } },
    include: { admins: true },
  });
});

// ---------------------------------------------------------------------------
// Role CRUD
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.ROLE_CREATE, async (payload) => {
  const { input } = payload as {
    input: { name: string; description?: string; permissionIds?: number[]; enabledDashboardWidgets?: string[] };
  };
  const { name, description, permissionIds, enabledDashboardWidgets } = input;

  validateDashboardWidgetKeys(enabledDashboardWidgets ?? []);

  const existing = await prisma.role.findUnique({ where: { name } });
  if (existing) {
    throw new Error(`Role with name '${name}' already exists`);
  }

  return prisma.$transaction(async (tx: any) => {
    const role = await tx.role.create({
      data: {
        name,
        description: description ?? null,
        enabledDashboardWidgets: enabledDashboardWidgets ?? [],
        ...(permissionIds && permissionIds.length > 0 && {
          permissions: {
            create: permissionIds.map((permissionId) => ({ permissionId })),
          },
        }),
      },
      include: {
        permissions: { include: { permission: true } },
      },
    });

    return role;
  });
});

registerDispatcher(ApprovalRequestType.ROLE_UPDATE, async (payload) => {
  const { id, input } = payload as {
    id: string;
    input: { name?: string; description?: string; isActive?: boolean; permissionIds?: number[]; enabledDashboardWidgets?: string[] };
  };
  const roleId = parseInt(id);

  if (input.enabledDashboardWidgets !== undefined) {
    validateDashboardWidgetKeys(input.enabledDashboardWidgets);
  }

  const existing = await prisma.role.findUnique({ where: { id: roleId } });
  if (!existing) {
    throw new Error("Role not found");
  }

  const role = await prisma.$transaction(async (tx: any) => {
    if (input.permissionIds !== undefined) {
      await tx.rolePermission.deleteMany({ where: { roleId } });
    }

    return tx.role.update({
      where: { id: roleId },
      data: {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.description !== undefined && { description: input.description }),
        ...(input.isActive !== undefined && { isActive: input.isActive }),
        ...(input.enabledDashboardWidgets !== undefined && {
          enabledDashboardWidgets: input.enabledDashboardWidgets,
        }),
        ...(input.permissionIds !== undefined && {
          permissions: {
            create: input.permissionIds.map((permissionId) => ({ permissionId })),
          },
        }),
      },
      include: {
        permissions: { include: { permission: true } },
      },
    });
  });

  await invalidateDashboardWidgetsCacheForRole(roleId);

  return role;
});

registerDispatcher(ApprovalRequestType.ROLE_DELETE, async (payload) => {
  const { id } = payload as { id: string };
  const roleId = parseInt(id);

  const existing = await prisma.role.findUnique({ where: { id: roleId } });
  if (!existing) {
    throw new Error("Role not found");
  }
  if (existing.isSystem) {
    throw new Error("System roles cannot be deleted");
  }

  const assignedUsersCount = await prisma.adminWebUser.count({
    where: { roleId },
  });
  if (assignedUsersCount > 0) {
    throw new Error(`Cannot delete role: ${assignedUsersCount} users are currently assigned to it.`);
  }

  return prisma.$transaction(async (tx: any) => {
    await tx.rolePermission.deleteMany({ where: { roleId } });
    return tx.role.delete({ where: { id: roleId } });
  });
});

// ---------------------------------------------------------------------------
// Checkbook Request Approval
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.CHECKBOOK_APPROVE, async (payload) => {
  const { id } = payload as { id: string };

  const { CheckbookRequestStatus } = await import("@prisma/client");

  return prisma.checkbookRequest.update({
    where: { id: parseInt(id) },
    data: {
      status: CheckbookRequestStatus.APPROVED,
      approvedAt: new Date(),
    },
  });
});

// ---------------------------------------------------------------------------
// System Settings Update
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.SYSTEM_SETTINGS_UPDATE, async (payload) => {
  const typedPayload = payload as
    | { key: string; value: string }
    | { settings: Array<{ key: string; value: string }> };

  const settings =
    "settings" in typedPayload
      ? typedPayload.settings
      : [{ key: typedPayload.key, value: typedPayload.value }];

  for (const { key, value } of settings) {
    await prisma.systemConfiguration.upsert({
      where: { key },
      update: { value, updatedAt: new Date() },
      create: {
        id: crypto.randomUUID(),
        key,
        value,
        updatedAt: new Date(),
      },
    });
  }

  return settings;
});

// ---------------------------------------------------------------------------
// Exchange Rate CRUD
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.EXCHANGE_RATE_CREATE, async (payload) => {
  const { input } = payload as {
    input: {
      currency: string;
      name: string;
      buying: number;
      selling: number;
      smallNoteBuying: number;
      smallNoteSelling: number;
      isActive?: boolean;
    };
  };

  return prisma.exchangeRate.create({
    data: {
      ...input,
      isActive: input.isActive ?? true,
      effectiveDate: new Date(),
    },
  });
});

registerDispatcher(ApprovalRequestType.EXCHANGE_RATE_UPDATE, async (payload) => {
  const { id, input } = payload as {
    id: string;
    input: {
      name?: string;
      buying?: number;
      selling?: number;
      smallNoteBuying?: number;
      smallNoteSelling?: number;
      isActive?: boolean;
    };
  };

  return prisma.exchangeRate.update({
    where: { id },
    data: {
      ...input,
      effectiveDate: new Date(),
    },
  });
});

registerDispatcher(ApprovalRequestType.EXCHANGE_RATE_DELETE, async (payload) => {
  const { id } = payload as { id: string };
  await prisma.exchangeRate.delete({ where: { id } });
  return true;
});

// ---------------------------------------------------------------------------
// Mobile User Account Link
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.MOBILE_USER_ACCOUNT_LINK, async (payload) => {
  const { userId, accountNumber, accountName, accountType, isPrimary } = payload as {
    userId: string;
    accountNumber: string;
    accountName?: string;
    accountType?: string;
    isPrimary?: boolean;
  };
  const mobileUserId = parseInt(userId);

  if (isPrimary) {
    await prisma.mobileUserAccount.updateMany({
      where: { mobileUserId, isPrimary: true },
      data: { isPrimary: false },
    });
  }

  const existingCount = await prisma.mobileUserAccount.count({ where: { mobileUserId } });
  const finalIsPrimary = isPrimary ?? (existingCount === 0);

  return prisma.mobileUserAccount.create({
    data: {
      mobileUserId,
      accountNumber,
      accountName: accountName || null,
      accountType: accountType || null,
      isPrimary: finalIsPrimary,
    },
  });
});

// ---------------------------------------------------------------------------
// Mobile User Account Unlink
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.MOBILE_USER_ACCOUNT_UNLINK, async (payload) => {
  const { userId, accountId } = payload as { userId: string; accountId: string };
  const mobileUserId = parseInt(userId);
  const id = parseInt(accountId);

  const account = await prisma.mobileUserAccount.findUnique({ where: { id } });
  if (!account || account.mobileUserId !== mobileUserId) {
    throw new Error("Account not found or does not belong to user");
  }

  if (account.isPrimary) {
    const nextAccount = await prisma.mobileUserAccount.findFirst({
      where: { mobileUserId, id: { not: id }, isActive: true },
      orderBy: { createdAt: "asc" },
    });
    if (nextAccount) {
      await prisma.mobileUserAccount.update({
        where: { id: nextAccount.id },
        data: { isPrimary: true },
      });
    }
  }

  await prisma.mobileUserAccount.delete({ where: { id } });
  return true;
});

// ---------------------------------------------------------------------------
// Mobile User Account Set Primary
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.MOBILE_USER_ACCOUNT_SET_PRIMARY, async (payload) => {
  const { userId, accountId } = payload as { userId: string; accountId: string };
  const mobileUserId = parseInt(userId);
  const id = parseInt(accountId);

  const account = await prisma.mobileUserAccount.findUnique({ where: { id } });
  if (!account || account.mobileUserId !== mobileUserId) {
    throw new Error("Account not found or does not belong to user");
  }

  await prisma.mobileUserAccount.updateMany({
    where: { mobileUserId, isPrimary: true },
    data: { isPrimary: false },
  });

  await prisma.mobileUserAccount.update({ where: { id }, data: { isPrimary: true } });
  return true;
});

// ---------------------------------------------------------------------------
// Device Approve
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.DEVICE_APPROVE, async (payload) => {
  const { deviceId } = payload as { deviceId: string };

  return prisma.$transaction(async (tx: any) => {
    const updated = await tx.mobileDevice.update({
      where: { id: deviceId },
      data: { isActive: true },
      select: { id: true, mobileUserId: true },
    });

    const primary = await tx.mobileDevice.findFirst({
      where: { mobileUserId: updated.mobileUserId, isPrimary: true },
      select: { id: true },
    });

    if (!primary) {
      await tx.mobileDevice.updateMany({
        where: { mobileUserId: updated.mobileUserId },
        data: { isPrimary: false },
      });
      await tx.mobileDevice.update({
        where: { id: updated.id },
        data: { isPrimary: true },
      });
    }

    return true;
  });
});

// ---------------------------------------------------------------------------
// Device Revoke
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.DEVICE_REVOKE, async (payload) => {
  const { deviceId } = payload as { deviceId: string };
  const device = await prisma.mobileDevice.findUnique({ where: { id: deviceId } });
  await prisma.$transaction([
    prisma.mobileDevice.update({ where: { id: deviceId }, data: { isActive: false, isPrimary: false } }),
    ...(device ? [prisma.deviceSession.updateMany({
      where: { mobileUserId: device.mobileUserId, deviceId: device.deviceId, isActive: true },
      data: { isActive: false, revokedAt: new Date(), revokedReason: "Device revoked (approved request)" },
    })] : []),
  ]);
  return true;
});

// ---------------------------------------------------------------------------
// Device Delete
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.DEVICE_DELETE, async (payload) => {
  const { deviceId } = payload as { deviceId: string };
  const device = await prisma.mobileDevice.findUnique({ where: { id: deviceId } });
  if (device) {
    await prisma.deviceSession.updateMany({
      where: { mobileUserId: device.mobileUserId, deviceId: device.deviceId, isActive: true },
      data: { isActive: false, revokedAt: new Date(), revokedReason: "Device deleted (approved request)" },
    });
  }
  await prisma.mobileDevice.delete({ where: { id: deviceId } });
  return true;
});

// ---------------------------------------------------------------------------
// Beneficiary Create
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.BENEFICIARY_CREATE, async (payload) => {
  const { userId, name, beneficiaryType, accountNumber, externalBankType, externalBankId, description, isActive } = payload as {
    userId: number;
    name: string;
    beneficiaryType: string;
    accountNumber?: string;
    externalBankType?: string;
    externalBankId?: string;
    description?: string;
    isActive?: boolean;
  };

  return prisma.beneficiary.create({
    data: {
      userId,
      name: name.trim(),
      beneficiaryType: beneficiaryType as any,
      accountNumber: accountNumber?.trim() || null,
      externalBankType: externalBankType as any || null,
      externalBankId: externalBankId || null,
      description: description?.trim() || null,
      isActive: isActive ?? true,
    },
  });
});

// ---------------------------------------------------------------------------
// Beneficiary Update
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.BENEFICIARY_UPDATE, async (payload) => {
  const { id, name, beneficiaryType, accountNumber, externalBankType, externalBankId, description, isActive } = payload as {
    id: string;
    name?: string;
    beneficiaryType?: string;
    accountNumber?: string;
    externalBankType?: string;
    externalBankId?: string;
    description?: string;
    isActive?: boolean;
  };

  return prisma.beneficiary.update({
    where: { id: parseInt(id) },
    data: {
      ...(name !== undefined && { name: name.trim() }),
      ...(beneficiaryType !== undefined && { beneficiaryType: beneficiaryType as any }),
      ...(accountNumber !== undefined && { accountNumber: accountNumber.trim() || null }),
      ...(externalBankType !== undefined && { externalBankType: externalBankType as any || null }),
      ...(externalBankId !== undefined && { externalBankId: externalBankId || undefined }),
      ...(description !== undefined && { description: description.trim() || null }),
      ...(isActive !== undefined && { isActive }),
    } as any,
  });
});

// ---------------------------------------------------------------------------
// Beneficiary Delete
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.BENEFICIARY_DELETE, async (payload) => {
  const { id } = payload as { id: string };
  await prisma.beneficiary.delete({ where: { id: parseInt(id) } });
  return true;
});

// ---------------------------------------------------------------------------
// Mobile User Block
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.MOBILE_USER_BLOCK, async (payload) => {
  const { userId, reason } = payload as { userId: string; reason?: string };
  const id = parseInt(userId);

  const [user] = await prisma.$transaction([
    prisma.mobileUser.update({
      where: { id },
      data: {
        isActive: false,
        isBlocked: true,
        blockedAt: new Date(),
        blockedBy: null, // Approval audit trail captures the maker
        blockReason: reason || null,
      },
    }),
    prisma.deviceSession.updateMany({
      where: { mobileUserId: id, isActive: true },
      data: { isActive: false, revokedAt: new Date(), revokedReason: "User blocked (approved request)" },
    }),
  ]);

  return user;
});

// ---------------------------------------------------------------------------
// Mobile User Unblock
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.MOBILE_USER_UNBLOCK, async (payload) => {
  const { userId } = payload as { userId: string };
  const id = parseInt(userId);

  return prisma.mobileUser.update({
    where: { id },
    data: {
      isActive: true,
      isBlocked: false,
      blockedAt: null,
      blockedBy: null,
      blockReason: null,
    },
  });
});

// ---------------------------------------------------------------------------
// Mobile User Reactivate
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.MOBILE_USER_REACTIVATE, async (payload) => {
  const { userId, performedBy } = payload as { userId: string; performedBy?: string };
  return reactivateMobileUser(parseInt(userId), performedBy ?? "system");
});

// ---------------------------------------------------------------------------
// Mobile User Deregister
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.MOBILE_USER_DEREGISTER, async (payload) => {
  const { userId, performedBy } = payload as { userId: string; performedBy?: string };
  const id = parseInt(userId);

  const [user] = await prisma.$transaction([
    prisma.mobileUser.update({
      where: { id },
      data: {
        isActive: false,
        isDeregistered: true,
        deregisteredAt: new Date(),
        deregisteredBy: performedBy ?? null,
        secretHash: null,
      },
    }),
    prisma.deviceSession.updateMany({
      where: { mobileUserId: id, isActive: true },
      data: { isActive: false, revokedAt: new Date(), revokedReason: "User deregistered (approved request)" },
    }),
    prisma.mobileDevice.deleteMany({ where: { mobileUserId: id } }),
  ]);

  return user;
});

registerDispatcher(ApprovalRequestType.THIRD_PARTY_USER_DEREGISTER, async (payload) => {
  const { customerNumber, performedBy, userIds } = payload as { customerNumber?: string; performedBy?: string; userIds?: string[] };

  let targetUserIds: number[] = [];

  if (userIds && userIds.length > 0) {
    targetUserIds = userIds.map((id) => parseInt(id));
  } else if (customerNumber) {
    const users = await prisma.mobileUser.findMany({
      where: {
        customerNumber,
        context: { not: "WALLET" },
      },
    });
    if (users.length === 0) {
      throw new Error(`No users found for customer number: ${customerNumber}`);
    }
    targetUserIds = users.map((u) => u.id);
  } else {
    throw new Error("Missing customerNumber or userIds");
  }

  await prisma.$transaction([
    prisma.mobileUser.updateMany({
      where: { id: { in: targetUserIds } },
      data: {
        isActive: false,
        isDeregistered: true,
        deregisteredAt: new Date(),
        deregisteredBy: performedBy ?? null,
        secretHash: null,
      },
    }),
    prisma.deviceSession.updateMany({
      where: { mobileUserId: { in: targetUserIds }, isActive: true },
      data: { isActive: false, revokedAt: new Date(), revokedReason: "User deregistered (approved request)" },
    }),
    prisma.mobileDevice.deleteMany({ where: { mobileUserId: { in: targetUserIds } } }),
  ]);

  return { deregisteredCount: targetUserIds.length };
});

// ---------------------------------------------------------------------------
// Third-Party User Block
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.THIRD_PARTY_USER_BLOCK, async (payload) => {
  const { customerNumber, performedBy, userIds, blockReason } = payload as {
    customerNumber?: string;
    performedBy?: string;
    userIds?: string[];
    blockReason?: string;
  };

  let targetUserIds: number[] = [];

  if (userIds && userIds.length > 0) {
    targetUserIds = userIds.map((id) => parseInt(id));
  } else if (customerNumber) {
    const users = await prisma.mobileUser.findMany({
      where: {
        customerNumber,
        context: { not: "WALLET" },
      },
    });
    if (users.length === 0) {
      throw new Error(`No users found for customer number: ${customerNumber}`);
    }
    targetUserIds = users.map((u) => u.id);
  } else {
    throw new Error("Missing customerNumber or userIds");
  }

  await prisma.$transaction([
    prisma.mobileUser.updateMany({
      where: { id: { in: targetUserIds } },
      data: {
        isActive: false,
        isBlocked: true,
        blockedAt: new Date(),
        blockedBy: null, // Approval audit trail captures the maker
        blockReason: blockReason || null,
      },
    }),
    prisma.deviceSession.updateMany({
      where: { mobileUserId: { in: targetUserIds }, isActive: true },
      data: { isActive: false, revokedAt: new Date(), revokedReason: "User blocked (approved request)" },
    }),
  ]);

  return { blockedCount: targetUserIds.length };
});

// ---------------------------------------------------------------------------
// Mobile User Password Reset
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.MOBILE_USER_PASSWORD_RESET, async (payload) => {
  const { input } = payload as { input: { userId: string; resetMemorableWord?: boolean } };
  const userId = parseInt(input.userId);

  const user = await prisma.mobileUser.findUnique({ where: { id: userId } });
  if (!user) {
    throw new Error(`User not found: ${userId}`);
  }

  // Generate 6-digit password for wallet users, 8-char alphanumeric for others
  const tempPassword = user.context === "WALLET"
    ? Math.floor(100000 + Math.random() * 900000).toString()
    : Math.random().toString(36).slice(-8);

  const passwordHash = await bcrypt.hash(tempPassword, 12);

  const updateData: any = { passwordHash };
  if (input.resetMemorableWord) {
    updateData.secretHash = null;
  }

  await prisma.mobileUser.update({
    where: { id: user.id },
    data: updateData,
  });

  // Set Redis flag for temporal password
  await redis.set(`RESET_PASSWORD:${user.id}`, "true");

  const profile = await prisma.mobileUserProfile.findUnique({
    where: { mobileUserId: user.id },
    select: { email: true, firstName: true, lastName: true },
  });

  await notificationService.sendTempPassword({ ...user, profile }, tempPassword);

  return { success: true, userId: user.id };
});

registerDispatcher(ApprovalRequestType.THIRD_PARTY_USER_PASSWORD_RESET, async (payload) => {
  const { customerNumber, resetMemorableWord, performedBy } = payload as {
    customerNumber: string;
    resetMemorableWord?: boolean;
    performedBy?: string;
  };

  const users = await prisma.mobileUser.findMany({
    where: {
      customerNumber,
      context: { not: "WALLET" },
    },
  });

  if (users.length === 0) {
    throw new Error(`No users found for customer number: ${customerNumber}`);
  }

  const results = [];
  for (const user of users) {
    const tempPassword = user.context === "WALLET"
      ? Math.floor(100000 + Math.random() * 900000).toString()
      : Math.random().toString(36).slice(-8);

    const passwordHash = await bcrypt.hash(tempPassword, 12);

    const updateData: any = { passwordHash };
    if (resetMemorableWord) {
      updateData.secretHash = null;
    }

    await prisma.mobileUser.update({
      where: { id: user.id },
      data: updateData,
    });

    await redis.set(`RESET_PASSWORD:${user.id}`, "true");

    const profile = await prisma.mobileUserProfile.findUnique({
      where: { mobileUserId: user.id },
      select: { email: true, firstName: true, lastName: true },
    });

    await notificationService.sendTempPassword({ ...user, profile }, tempPassword);

    results.push({ userId: user.id, customerNumber: user.customerNumber });
  }

  return { success: true, count: results.length, results };
});

// ---------------------------------------------------------------------------
// Mobile User Delete
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.MOBILE_USER_DELETE, async (payload) => {
  const { id } = payload as { id: string };
  return prisma.mobileUser.delete({ where: { id: parseInt(id) } });
});

// ---------------------------------------------------------------------------
// Biller CRUD
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.BILLER_CREATE, async (payload) => {
  const { input } = payload as { input: Record<string, unknown> };
  const created = await prisma.biller.create({ data: input as any });
  await BillerCacheService.invalidate(created.slug, created.id);
  return created;
});

registerDispatcher(ApprovalRequestType.BILLER_UPDATE, async (payload) => {
  const { id, input } = payload as { id: string; input: Record<string, unknown> };
  const updated = await prisma.biller.update({ where: { id }, data: input as any });
  await BillerCacheService.invalidate(updated.slug, id);
  return updated;
});

registerDispatcher(ApprovalRequestType.BILLER_DELETE, async (payload) => {
  const { id } = payload as { id: string };
  const biller = await prisma.biller.findUnique({ where: { id } });
  await prisma.biller.delete({ where: { id } });
  if (biller) await BillerCacheService.invalidate(biller.slug, id);
  return true;
});

// ---------------------------------------------------------------------------
// Third Party Update
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.THIRD_PARTY_UPDATE, async (payload) => {
  const { id, input } = payload as { id: string; input: Record<string, unknown> };
  return prisma.thirdPartyClient.update({ where: { id }, data: input as any });
});

// ---------------------------------------------------------------------------
// Support Ticket Close
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.SUPPORT_TICKET_CLOSE, async (payload) => {
  const { id, resolution } = payload as { id: string; resolution?: string };

  const { TicketStatus } = await import("@prisma/client");

  return prisma.supportTicket.update({
    where: { id: parseInt(id) },
    data: {
      status: TicketStatus.CLOSED,
      closedAt: new Date(),
    } as any,
  });
});

// ---------------------------------------------------------------------------
// Account Category CRUD
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.ACCOUNT_CATEGORY_CREATE, async (payload) => {
  const { input } = payload as {
    input: {
      category: string;
      displayToMobile?: boolean;
      dailyLimit?: number;
      weeklyLimit?: number;
      monthlyLimit?: number;
    };
  };

  return prisma.accountCategory.create({
    data: {
      category: input.category,
      displayToMobile: input.displayToMobile ?? true,
      dailyLimit: input.dailyLimit ?? 0,
      weeklyLimit: input.weeklyLimit ?? 0,
      monthlyLimit: input.monthlyLimit ?? 0,
    },
  });
});

registerDispatcher(ApprovalRequestType.ACCOUNT_CATEGORY_UPDATE, async (payload) => {
  const { id, input } = payload as {
    id: string;
    input: {
      category?: string;
      displayToMobile?: boolean;
      dailyLimit?: number;
      weeklyLimit?: number;
      monthlyLimit?: number;
    };
  };

  const data: Record<string, unknown> = {};
  if (input.category !== undefined) data.category = input.category;
  if (input.displayToMobile !== undefined) data.displayToMobile = input.displayToMobile;
  if (input.dailyLimit !== undefined) data.dailyLimit = input.dailyLimit;
  if (input.weeklyLimit !== undefined) data.weeklyLimit = input.weeklyLimit;
  if (input.monthlyLimit !== undefined) data.monthlyLimit = input.monthlyLimit;

  return prisma.accountCategory.update({
    where: { id: parseInt(id) },
    data,
  });
});

registerDispatcher(ApprovalRequestType.ACCOUNT_CATEGORY_DELETE, async (payload) => {
  const { id } = payload as { id: string };
  await prisma.accountCategory.delete({ where: { id: parseInt(id) } });
  return true;
});

registerDispatcher(ApprovalRequestType.TRANSACTION_TYPE_LIMIT_UPDATE, async (payload) => {
  const { input } = payload as {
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
  };

  return Promise.all(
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
});

// ---------------------------------------------------------------------------
// Notification Channel Config Update
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.NOTIFICATION_CHANNEL_CONFIG_UPDATE, async (payload) => {
  const { input } = payload as {
    input: {
      entries: Array<{
        notificationType: string;
        pushEnabled: boolean;
        smsEnabled: boolean;
        emailEnabled: boolean;
      }>;
    };
  };

  return Promise.all(
    input.entries.map((entry) =>
      prisma.notificationChannelConfig.upsert({
        where: { notificationType: entry.notificationType as NotificationType },
        create: {
          notificationType: entry.notificationType as NotificationType,
          pushEnabled: entry.pushEnabled,
          smsEnabled: entry.smsEnabled,
          emailEnabled: entry.emailEnabled,
        },
        update: {
          pushEnabled: entry.pushEnabled,
          smsEnabled: entry.smsEnabled,
          emailEnabled: entry.emailEnabled,
        },
      })
    )
  );
});

// ---------------------------------------------------------------------------
// Beneficiary Toggle Status
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.BENEFICIARY_TOGGLE_STATUS, async (payload) => {
  const { id } = payload as { id: string };
  const beneficiary = await prisma.beneficiary.findUnique({ where: { id: parseInt(id) } });
  if (!beneficiary) throw new Error("Beneficiary not found");

  return prisma.beneficiary.update({
    where: { id: parseInt(id) },
    data: { isActive: !beneficiary.isActive },
  });
});

// ---------------------------------------------------------------------------
// Checkbook Request Update
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.CHECKBOOK_REQUEST_UPDATE, async (payload) => {
  const { id, input } = payload as { id: string; input: Record<string, unknown> };
  return prisma.checkbookRequest.update({
    where: { id: parseInt(id) },
    data: input as any,
  });
});

// ---------------------------------------------------------------------------
// Mobile User Create
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.MOBILE_USER_CREATE, async (payload) => {
  const { input } = payload as { input: Record<string, unknown> };
  return prisma.mobileUser.create({ data: input as any });
});

// ---------------------------------------------------------------------------
// Mobile User Update
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.MOBILE_USER_UPDATE, async (payload) => {
  const { id, input } = payload as { id: string; input: Record<string, unknown> };
  return prisma.mobileUser.update({ where: { id: parseInt(id) }, data: input as any });
});

// ---------------------------------------------------------------------------
// Mobile User Account Freeze / Unfreeze
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.MOBILE_USER_ACCOUNT_FREEZE, async (payload) => {
  const { accountId } = payload as { accountId: string };
  return prisma.mobileUserAccount.update({
    where: { id: parseInt(accountId) },
    data: { frozen: true },
  });
});

registerDispatcher(ApprovalRequestType.MOBILE_USER_ACCOUNT_UNFREEZE, async (payload) => {
  const { accountId } = payload as { accountId: string };
  return prisma.mobileUserAccount.update({
    where: { id: parseInt(accountId) },
    data: { frozen: false },
  });
});

// ---------------------------------------------------------------------------
// Mobile User Profile CRUD
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.MOBILE_USER_PROFILE_CREATE, async (payload) => {
  const { input } = payload as { input: Record<string, unknown> };
  return prisma.mobileUserProfile.create({ data: input as any });
});

registerDispatcher(ApprovalRequestType.MOBILE_USER_PROFILE_UPDATE, async (payload) => {
  const { mobileUserId, input } = payload as { mobileUserId: number; input: Record<string, unknown> };
  return prisma.mobileUserProfile.update({ where: { mobileUserId }, data: input as any });
});

registerDispatcher(ApprovalRequestType.MOBILE_USER_PROFILE_DELETE, async (payload) => {
  const { mobileUserId } = payload as { mobileUserId: string };
  await prisma.mobileUserProfile.delete({ where: { mobileUserId: parseInt(mobileUserId) } });
  return true;
});

// ---------------------------------------------------------------------------
// KYC Verify
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.KYC_VERIFY, async (payload) => {
  const { mobileUserId, notes } = payload as { mobileUserId: number; notes?: string };
  const regionCurrency = getRegionCurrency(await ConfigurationService.getRegion());

  return prisma.$transaction(async (tx: any) => {
    await tx.mobileUser.update({
      where: { id: mobileUserId },
      data: { isActive: true },
    });

    const updatedKyc = await tx.mobileUserKYC.update({
      where: { mobileUserId },
      data: {
        kycComplete: true,
        kycVerifiedAt: new Date(),
      },
      include: { mobileUser: { include: { profile: true } }, walletTier: true },
    });

    if (updatedKyc.mobileUser.context === "WALLET") {
      const profile = updatedKyc.mobileUser.profile;
      const holderName = profile ? `${profile.firstName} ${profile.lastName}`.trim() : null;

      await tx.mobileUserAccount.upsert({
        where: {
          mobileUserId_accountNumber_context: {
            mobileUserId,
            accountNumber: updatedKyc.mobileUser.phoneNumber || `WALLET_${mobileUserId}`,
            context: "WALLET",
          },
        },
        create: {
          mobileUserId,
          context: "WALLET",
          accountNumber: updatedKyc.mobileUser.phoneNumber || `WALLET_${mobileUserId}`,
          accountName: "Wallet Account",
          accountType: "WALLET",
          currency: regionCurrency,
          holderName: holderName || updatedKyc.mobileUser.username || "Wallet User",
          isPrimary: true,
          isActive: true,
        },
        update: {
          holderName: holderName || undefined,
          isActive: true,
        },
      });
    }

    return updatedKyc;
  });
});

// ---------------------------------------------------------------------------
// Wallet Tier CRUD
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.WALLET_TIER_CREATE, async (payload) => {
  const { input } = payload as { input: Record<string, unknown> };
  return prisma.walletTier.create({ data: input as any });
});

registerDispatcher(ApprovalRequestType.WALLET_TIER_UPDATE, async (payload) => {
  const { id, input } = payload as { id: string; input: Record<string, unknown> };
  return prisma.walletTier.update({ where: { id: parseInt(id) }, data: input as any });
});

registerDispatcher(ApprovalRequestType.WALLET_TIER_DELETE, async (payload) => {
  const { id } = payload as { id: string };
  await prisma.walletTier.delete({ where: { id: parseInt(id) } });
  return true;
});

// ---------------------------------------------------------------------------
// App Screen CRUD
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.APP_SCREEN_CREATE, async (payload) => {
  const { input } = payload as { input: Record<string, unknown> };
  return prisma.appScreen.create({ data: input as any });
});

registerDispatcher(ApprovalRequestType.APP_SCREEN_UPDATE, async (payload) => {
  const { id, input } = payload as { id: string; input: Record<string, unknown> };
  return prisma.appScreen.update({ where: { id }, data: input as any });
});

registerDispatcher(ApprovalRequestType.APP_SCREEN_DELETE, async (payload) => {
  const { id } = payload as { id: string };
  await prisma.appScreen.delete({ where: { id } });
  return true;
});

// ---------------------------------------------------------------------------
// Workflow CRUD
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.WORKFLOW_CREATE, async (payload) => {
  const { input } = payload as { input: Record<string, unknown> };
  return prisma.workflow.create({ data: input as any });
});

registerDispatcher(ApprovalRequestType.WORKFLOW_UPDATE, async (payload) => {
  const { id, input } = payload as { id: string; input: Record<string, unknown> };
  return prisma.workflow.update({ where: { id }, data: input as any });
});

registerDispatcher(ApprovalRequestType.WORKFLOW_DELETE, async (payload) => {
  const { id } = payload as { id: string };
  await prisma.workflow.delete({ where: { id } });
  return true;
});

// ---------------------------------------------------------------------------
// Workflow Step CRUD
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.WORKFLOW_STEP_CREATE, async (payload) => {
  const { input } = payload as { input: Record<string, unknown> };
  return prisma.workflowStep.create({ data: input as any });
});

registerDispatcher(ApprovalRequestType.WORKFLOW_STEP_UPDATE, async (payload) => {
  const { id, input } = payload as { id: string; input: Record<string, unknown> };
  return prisma.workflowStep.update({ where: { id }, data: input as any });
});

registerDispatcher(ApprovalRequestType.WORKFLOW_STEP_DELETE, async (payload) => {
  const { id } = payload as { id: string };
  await prisma.workflowStep.delete({ where: { id } });
  return true;
});

// ---------------------------------------------------------------------------
// Form CRUD
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.FORM_CREATE, async (payload) => {
  const { input, createdBy } = payload as {
    input: Record<string, unknown>;
    createdBy: number;
  };
  return prisma.form.create({ data: { ...input, createdBy } as any });
});

registerDispatcher(ApprovalRequestType.FORM_UPDATE, async (payload) => {
  const { id, input } = payload as { id: string; input: Record<string, unknown> };
  return prisma.form.update({ where: { id }, data: input as any });
});

registerDispatcher(ApprovalRequestType.FORM_DELETE, async (payload) => {
  const { id } = payload as { id: string };
  await prisma.form.delete({ where: { id } });
  return true;
});

// ---------------------------------------------------------------------------
// Translation CRUD
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.TRANSLATION_CREATE, async (payload) => {
  const { input } = payload as { input: Record<string, unknown> };
  return prisma.language.create({ data: input as any });
});

registerDispatcher(ApprovalRequestType.TRANSLATION_UPDATE, async (payload) => {
  const { code, input } = payload as { code: string; input: Record<string, unknown> };
  return prisma.language.update({ where: { code }, data: input as any });
});

registerDispatcher(ApprovalRequestType.TRANSLATION_DELETE, async (payload) => {
  const { code } = payload as { code: string };
  await prisma.language.delete({ where: { code } });
  return true;
});

// ---------------------------------------------------------------------------
// External Bank CRUD
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.EXTERNAL_BANK_CREATE, async (payload) => {
  const { name, code, institutionCode, type } = payload as {
    name: string;
    code: string;
    institutionCode?: string;
    type: string;
  };
  return prisma.externalBank.create({
    data: { name, code, institutionCode: institutionCode || null, type: type as ExternalBankType },
  });
});

registerDispatcher(ApprovalRequestType.EXTERNAL_BANK_UPDATE, async (payload) => {
  const { id, name, code, institutionCode, type } = payload as {
    id: string;
    name: string;
    code: string;
    institutionCode?: string;
    type: string;
  };
  return prisma.externalBank.update({
    where: { id },
    data: { name, code, institutionCode: institutionCode || null, type: type as ExternalBankType },
  });
});

registerDispatcher(ApprovalRequestType.EXTERNAL_BANK_DELETE, async (payload) => {
  const { id } = payload as { id: string };
  const beneficiaryCount = await prisma.beneficiary.count({
    where: { externalBankId: id },
  });
  if (beneficiaryCount > 0) {
    // Beneficiaries reference this bank — deactivate to preserve referential integrity
    return prisma.externalBank.update({ where: { id }, data: { isActive: false } });
  }
  return prisma.externalBank.delete({ where: { id } });
});

// ---------------------------------------------------------------------------
// Database Migration
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.DATABASE_MIGRATION, async (payload) => {
  const { id, duplicateStrategy } = payload as {
    id: string;
    duplicateStrategy: "FAIL_ON_DUPLICATE" | "SKIP_DUPLICATES" | "UPDATE_EXISTING";
  };
  const { executeMigration } = await import("@/lib/services/migration-executor");
  return executeMigration(parseInt(id, 10), duplicateStrategy ?? "FAIL_ON_DUPLICATE");
});

// ---------------------------------------------------------------------------
// Backup Restore
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.BACKUP_RESTORE, async (payload) => {
  const { filename, userId, userEmail, userName } = payload as {
    filename: string;
    userId: string;
    userEmail: string;
    userName: string;
  };
  await jobWorker.enqueue(
    "RESTORE_BACKUP",
    { filename, userId, userEmail, userName },
    { priority: 10, maxAttempts: 1 }
  );
  return true;
});

// ---------------------------------------------------------------------------
// Approval Config Update
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.APPROVAL_CONFIG_UPDATE, async (payload) => {
  const { type, updates } = payload as {
    type: ApprovalRequestType;
    updates: Partial<{ requiredLevels: number; expiryHours: number; isActive: boolean }>;
  };

  const { updateApprovalConfig } = await import("./config");
  return updateApprovalConfig(type, updates);
});

// ---------------------------------------------------------------------------
// Contact Information Update
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.CONTACT_INFORMATION_UPDATE, async (payload) => {
  const { input } = payload as {
    input: { supportPhone: string; supportEmail: string; whatsappNumber?: string | null };
  };

  const existing = await prisma.contactInformation.findFirst({
    orderBy: { id: "desc" },
  });

  if (existing) {
    return prisma.contactInformation.update({
      where: { id: existing.id },
      data: {
        supportPhone: input.supportPhone,
        supportEmail: input.supportEmail,
        whatsappNumber: input.whatsappNumber ?? null,
      },
    });
  }

  return prisma.contactInformation.create({
    data: {
      supportPhone: input.supportPhone,
      supportEmail: input.supportEmail,
      whatsappNumber: input.whatsappNumber ?? null,
    },
  });
});

// ---------------------------------------------------------------------------
// Merchant CRUD
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.MERCHANT_CREATE, async (payload) => {
  const { input } = payload as { input: any };
  return MerchantService.createMerchant(input);
});

registerDispatcher(ApprovalRequestType.MERCHANT_UPDATE, async (payload) => {
  const { id, input } = payload as { id: string; input: any };
  return MerchantService.updateMerchant(id, input);
});

registerDispatcher(ApprovalRequestType.MERCHANT_DELETE, async (payload) => {
  const { id } = payload as { id: string };
  return MerchantService.deleteMerchant(id);
});

registerDispatcher(ApprovalRequestType.MERCHANT_KYC_VERIFY, async (payload) => {
  const { merchantId } = payload as { merchantId: string };
  return MerchantService.verifyKYC(merchantId);
});

// ---------------------------------------------------------------------------
// Admin-portal registration requests
// ---------------------------------------------------------------------------

registerDispatcher(ApprovalRequestType.ADMIN_REGISTRATION_CREATE, async (payload) => {
  return createAdminRegistrationRequest(payload as CreateAdminRegistrationInput);
});

registerDispatcher(ApprovalRequestType.REGISTRATION_APPROVE, async (payload) => {
  const { registrationId, processedBy } = payload as { registrationId: number; processedBy: number };
  return processRegistrationValidation(registrationId, processedBy);
});
