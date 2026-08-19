import { prisma } from "@/lib/db/prisma";

/**
 * Set the current user context for Row-Level Security (RLS)
 * This must be called before any Prisma operations when RLS enforcement is needed
 * 
 * @param userId - The admin user ID
 * @param roleId - The admin user role ID (null for super admin)
 * @returns Promise that resolves when context is set
 * 
 * @example
 * ```typescript
 * await setRLSContext(adminUserId, adminRoleId);
 * const users = await prisma.mobileUser.findMany(); // Will respect RLS policies
 * ```
 */
export async function setRLSContext(userId: number, roleId: number | null): Promise<void> {
  try {
    // Note: SET LOCAL only works within a transaction block
    // Prisma automatically wraps queries in transactions when needed
    // For interactive/long-running transactions, wrap your code in prisma.$transaction()

    await prisma.$executeRaw`
      SELECT
        set_config('app.current_user_id', ${userId.toString()}, false),
        set_config('app.current_user_role_id', ${(roleId ?? '').toString()}, false)
    `;
  } catch (error) {
    console.error("Failed to set RLS context:", error);
    throw error;
  }
}

/**
 * Clear the RLS context (reset session variables)
 */
export async function clearRLSContext(): Promise<void> {
  try {
    await prisma.$executeRaw`SELECT set_config('app.current_user_id', '', false)`;
    await prisma.$executeRaw`SELECT set_config('app.current_user_role_id', '', false)`;
  } catch (error) {
    console.error("Failed to clear RLS context:", error);
  }
}

/**
 * Execute a Prisma operation with RLS context
 * This is a convenience wrapper that sets context, runs the operation, and clears context
 * 
 * @param userId - The admin user ID
 * @param roleId - The admin user role ID (null for super admin)
 * @param operation - The Prisma operation to execute
 * @returns The result of the operation
 * 
 * @example
 * ```typescript
 * const users = await withRLSContext(adminUserId, adminRoleId, async () => {
 *   return prisma.mobileUser.findMany();
 * });
 * ```
 */
export async function withRLSContext<T>(
  userId: number,
  roleId: number | null,
  operation: () => Promise<T>
): Promise<T> {
  await setRLSContext(userId, roleId);
  try {
    return await operation();
  } finally {
    await clearRLSContext();
  }
}

/**
 * Execute a Prisma operation bypassing RLS (as postgres superuser)
 * Use this only for system operations like migrations, seeds, or admin tasks
 * 
 * @param operation - The Prisma operation to execute
 * @returns The result of the operation
 * 
 * @example
 * ```typescript
 * const allUsers = await bypassRLS(async () => {
 *   return prisma.mobileUser.findMany();
 * });
 * ```
 */
export async function bypassRLS<T>(operation: () => Promise<T>): Promise<T> {
  // Postgres superuser already bypasses RLS by default
  // This is just a semantic wrapper for clarity
  return operation();
}

/**
 * Test RLS context and permissions
 * Use this for debugging RLS issues
 */
export async function testRLSContext(): Promise<{
  userId: number | null;
  roleId: number | null;
  isSuperAdmin: boolean;
  canReadMobileUsers: boolean;
}> {
  const result = await prisma.$queryRaw<Array<{
    user_id: number | null;
    role_id: number | null;
    is_super_admin: boolean;
    can_read_mobile_users: boolean;
  }>>`
    SELECT 
      app_current_user_id() as user_id,
      app_current_user_role_id() as role_id,
      app_is_super_admin() as is_super_admin,
      app_has_permission('mobile_users', 'read') as can_read_mobile_users
  `;

  const row = result[0];
  return {
    userId: row.user_id,
    roleId: row.role_id,
    isSuperAdmin: row.is_super_admin,
    canReadMobileUsers: row.can_read_mobile_users,
  };
}
