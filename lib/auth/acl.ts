import { prisma } from "@/lib/db/prisma";
import { redis } from "@/lib/db/redis";
import { cache } from "react";

export interface PermissionCheck {
  allowed: boolean;
  roleName?: string;
  isSuperAdmin: boolean;
}

export interface UserPermissions {
  userId: number;
  roleId: number | null;
  roleName: string | null;
  isSuperAdmin: boolean;
  permissions: Set<string>;
}

const PERMISSIONS_TTL = 60; // seconds
function permKey(userId: number) { return `acl:perms:${userId}`; }

/** Call this when a user's role or permissions change so the next check is fresh. */
export async function invalidateUserPermissionsCache(userId: number): Promise<void> {
  try {
    await redis.del(permKey(userId));
  } catch { /* non-fatal */ }
}

async function fetchUserPermissions(userId: number): Promise<UserPermissions> {
  try {
    const cached = await redis.get(permKey(userId));
    if (cached) {
      const raw = JSON.parse(cached);
      return { ...raw, permissions: new Set<string>(raw.permissions) };
    }
  } catch { /* fall through to DB */ }

  const user = await prisma.adminWebUser.findUnique({
    where: { id: userId },
    include: {
      role: {
        include: {
          permissions: {
            include: { permission: true },
          },
        },
      },
    },
  });

  if (!user) {
    const empty: UserPermissions = {
      userId,
      roleId: null,
      roleName: null,
      isSuperAdmin: false,
      permissions: new Set(),
    };
    try {
      await redis.setex(permKey(userId), PERMISSIONS_TTL, JSON.stringify({ ...empty, permissions: [] }));
    } catch { /* non-fatal */ }
    return empty;
  }

  const permSet = new Set<string>();
  if (user.role) {
    for (const rp of user.role.permissions) {
      permSet.add(`${rp.permission.resource}:${rp.permission.action}`);
    }
    if (user.role.name === "Super Admin") permSet.add("*:*");
  }

  const result: UserPermissions = {
    userId: user.id,
    roleId: user.roleId,
    roleName: user.role?.name || null,
    isSuperAdmin: user.role?.name === "Super Admin",
    permissions: permSet,
  };

  try {
    await redis.setex(
      permKey(userId),
      PERMISSIONS_TTL,
      JSON.stringify({ ...result, permissions: Array.from(permSet) })
    );
  } catch { /* non-fatal */ }

  return result;
}

/**
 * Get all permissions for a user.
 * Redis provides cross-worker caching (60 s TTL); React cache() deduplicates
 * within a single request so Redis is hit at most once per user per request.
 */
export const getUserPermissions = cache(fetchUserPermissions);

function isPrivileged(userPerms: UserPermissions): boolean {
  return userPerms.isSuperAdmin || userPerms.permissions.has("*:*");
}

export async function hasPermission(userId: number, resource: string, action: string): Promise<boolean> {
  const userPerms = await getUserPermissions(userId);
  if (isPrivileged(userPerms)) return true;
  return userPerms.permissions.has(`${resource}:${action}`);
}

export async function hasAllPermissions(
  userId: number,
  checks: Array<{ resource: string; action: string }>
): Promise<boolean> {
  const userPerms = await getUserPermissions(userId);
  if (isPrivileged(userPerms)) return true;
  return checks.every((c) => userPerms.permissions.has(`${c.resource}:${c.action}`));
}

export async function hasAnyPermission(
  userId: number,
  checks: Array<{ resource: string; action: string }>
): Promise<boolean> {
  const userPerms = await getUserPermissions(userId);
  if (isPrivileged(userPerms)) return true;
  return checks.some((c) => userPerms.permissions.has(`${c.resource}:${c.action}`));
}

export async function requirePermission(userId: number, resource: string, action: string): Promise<void> {
  const allowed = await hasPermission(userId, resource, action);
  if (!allowed) throw new Error(`Permission denied: ${resource}:${action}`);
}

export async function checkPermission(
  userId: number,
  resource: string,
  action: string
): Promise<PermissionCheck> {
  const userPerms = await getUserPermissions(userId);
  const allowed = isPrivileged(userPerms) || userPerms.permissions.has(`${resource}:${action}`);
  return { allowed, roleName: userPerms.roleName ?? undefined, isSuperAdmin: userPerms.isSuperAdmin };
}

export async function getUserResources(userId: number): Promise<string[]> {
  const userPerms = await getUserPermissions(userId);
  if (isPrivileged(userPerms)) return ["*"];
  const resources = new Set<string>();
  for (const perm of userPerms.permissions) {
    const [resource] = perm.split(":");
    resources.add(resource);
  }
  return Array.from(resources);
}

export const ACL = {
  // Mobile Users
  canViewMobileUsers: (userId: number) => hasPermission(userId, "mobile_users", "read"),
  canCreateMobileUsers: (userId: number) => hasPermission(userId, "mobile_users", "create"),
  canUpdateMobileUsers: (userId: number) => hasPermission(userId, "mobile_users", "update"),
  canDeleteMobileUsers: (userId: number) => hasPermission(userId, "mobile_users", "delete"),

  // Transactions
  canViewTransactions: (userId: number) => hasPermission(userId, "transactions", "read"),
  canCreateTransactions: (userId: number) => hasPermission(userId, "transactions", "create"),
  canApproveTransactions: (userId: number) => hasPermission(userId, "transactions", "approve"),

  // Checkbooks
  canViewCheckbooks: (userId: number) => hasPermission(userId, "checkbook_requests", "read"),
  canApproveCheckbooks: (userId: number) => hasPermission(userId, "checkbook_requests", "approve"),

  // Registration Requests
  canViewRegistrations: (userId: number) => hasPermission(userId, "registration_requests", "read"),
  canCreateRegistrations: (userId: number) => hasPermission(userId, "registration_requests", "create"),
  canApproveRegistrations: (userId: number) => hasPermission(userId, "registration_requests", "approve"),

  // Admin Users
  canViewAdminUsers: (userId: number) => hasPermission(userId, "admin_users", "read"),
  canCreateAdminUsers: (userId: number) => hasPermission(userId, "admin_users", "create"),
  canUpdateAdminUsers: (userId: number) => hasPermission(userId, "admin_users", "update"),

  // Roles
  canViewRoles: (userId: number) => hasPermission(userId, "roles", "read"),
  canManageRoles: (userId: number) => hasPermission(userId, "roles", "update"),

  // Cardless Withdrawals
  canViewCardlessWithdrawals: (userId: number) => hasPermission(userId, "cardless_withdrawals", "read"),

  // System Config
  canViewSystemConfig: (userId: number) => hasPermission(userId, "system_config", "read"),
  canUpdateSystemConfig: (userId: number) => hasPermission(userId, "system_config", "update"),

  // Merchants
  canViewMerchants: (userId: number) => hasPermission(userId, "merchants", "read"),
  canCreateMerchants: (userId: number) => hasPermission(userId, "merchants", "create"),
  canUpdateMerchants: (userId: number) => hasPermission(userId, "merchants", "update"),
  canDeleteMerchants: (userId: number) => hasPermission(userId, "merchants", "delete"),
};
