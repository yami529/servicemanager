import { prisma } from "@/lib/db/prisma";
import { GraphQLError } from "graphql";
import { assertEntityNotLocked } from "@/lib/approval/check-lock";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { ApprovalRequestType } from "@/lib/approval/types";
import type { GraphQLContext } from "@/lib/graphql/context";
import { getUserPermissions, checkPermission } from "@/lib/auth/acl";
import { validateDashboardWidgetKeys } from "@/lib/dashboard/widget-catalog";
import {
  getUserDashboardWidgets,
  invalidateDashboardWidgetsCacheForRole,
} from "@/lib/dashboard/widgets-cache";
import { AuditStatus, AuditUserType, auditLogger, AuditEventType } from "@/lib/audit";

/**
 * Resolvers for Role and Permission ACL system
 */
export const roleResolvers = {
  Query: {
    /**
     * Get all roles
     */
    roles: async (_: any, __: any, context: any) => {

      return prisma.role.findMany({
        include: {
          permissions: {
            include: {
              permission: true,
            },
          },
        },
        orderBy: { name: "asc" },
        take: 100,
      });
    },

    /**
     * Get single role by ID
     */
    role: async (_: any, { id }: { id: string }, context: any) => {

      const role = await prisma.role.findUnique({
        where: { id: parseInt(id) },
        include: {
          permissions: {
            include: {
              permission: true,
            },
          },
        },
      });

      if (!role) {
        throw new GraphQLError("Role not found", {
          extensions: { code: "NOT_FOUND" },
        });
      }

      return role;
    },

    /**
     * Get all permissions
     */
    permissions: async (_: any, __: any, context: any) => {

      return prisma.permission.findMany({
        orderBy: [{ resource: "asc" }, { action: "asc" }],
        take: 1000,
      });
    },

    /**
     * Check if current user has a specific permission
     */
    checkPermission: async (
      _: any,
      { resource, action }: { resource: string; action: string },
      context: any
    ) => {
      return checkPermission(context.adminUserId, resource, action);
    },

    /**
     * Get current user's permissions
     */
    myPermissions: async (_: any, __: any, context: any) => {
      const userPerms = await getUserPermissions(context.adminUserId);

      // If super admin, return all permissions
      if (userPerms.isSuperAdmin || userPerms.permissions.has("*:*")) {
        return prisma.permission.findMany();
      }

      // Convert permission set to permission objects
      const permissionKeys = Array.from(userPerms.permissions);
      const permissions = await prisma.permission.findMany({
        where: {
          OR: permissionKeys.map((key) => {
            const [resource, action] = key.split(":");
            return { resource, action };
          }),
        },
      });

      return permissions;
    },

    /**
     * Get current user's enabled dashboard widget keys
     */
    myDashboardWidgets: async (_: any, __: any, context: any) => {
      return getUserDashboardWidgets(context.adminUserId);
    },
  },

  Mutation: {
    /**
     * Create a new role
     */
    createRole: async (
      _: any,
      { input }: { input: { name: string; description?: string; permissionIds: number[]; enabledDashboardWidgets?: string[] } },
      context: any
    ) => {
      validateDashboardWidgetKeys(input.enabledDashboardWidgets ?? []);

      const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.ROLE_CREATE,
        { input },
        context.adminUserId?.toString() ?? "",
        context.adminUser?.name ?? null,
        context.adminUser?.email ?? "",
        "Role",
        undefined
      );
      if (approvalCheck.approvalRequired) {
        throw new GraphQLError(approvalCheck.message!, {
          extensions: { code: "APPROVAL_REQUIRED", requestId: approvalCheck.approvalRequest._id.toString() },
        });
      }

      const existing = await prisma.role.findUnique({ where: { name: input.name } });
      if (existing) {
        throw new GraphQLError(`Role with name '${input.name}' already exists`, {
          extensions: { code: "BAD_USER_INPUT" },
        });
      }

      const role = await prisma.role.create({
        data: {
          name: input.name,
          description: input.description,
          enabledDashboardWidgets: input.enabledDashboardWidgets ?? [],
          permissions: {
            create: input.permissionIds.map((permissionId) => ({ permissionId })),
          },
        },
        include: {
          permissions: { include: { permission: true } },
        },
      });

      await auditLogger.log({
        eventType: AuditEventType.ROLE_CREATED,
        userId: context.adminUserId,
        username: context.adminUser?.email,
        userType: AuditUserType.ADMIN,
        action: "create",
        entityType: "role",
        entityId: role.id.toString(),
        entityName: role.name,
        status: AuditStatus.SUCCESS,
        details: { permissionCount: input.permissionIds.length },
      });

      return role;
    },

    /**
     * Update an existing role
     */
    updateRole: async (
      _: any,
      { id, input }: { id: string; input: { name?: string; description?: string; isActive?: boolean; permissionIds?: number[]; enabledDashboardWidgets?: string[] } },
      context: any
    ) => {
      if (input.enabledDashboardWidgets !== undefined) {
        validateDashboardWidgetKeys(input.enabledDashboardWidgets);
      }

      // Check for pending approval lock
      await assertEntityNotLocked("Role", id);

      const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.ROLE_UPDATE,
        { id, input },
        context.adminUserId?.toString() ?? "",
        context.adminUser?.name ?? null,
        context.adminUser?.email ?? "",
        "Role",
        id
      );
      if (approvalCheck.approvalRequired) {
        throw new GraphQLError(approvalCheck.message!, {
          extensions: { code: "APPROVAL_REQUIRED", requestId: approvalCheck.approvalRequest._id.toString() },
        });
      }

      const roleId = parseInt(id);
      const existing = await prisma.role.findUnique({ where: { id: roleId } });
      if (!existing) {
        throw new GraphQLError("Role not found", { extensions: { code: "NOT_FOUND" } });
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

      await auditLogger.log({
        eventType: AuditEventType.ROLE_UPDATED,
        userId: context.adminUserId,
        username: context.adminUser?.email,
        userType: AuditUserType.ADMIN,
        action: "update",
        entityType: "role",
        entityId: role.id.toString(),
        entityName: role.name,
        status: AuditStatus.SUCCESS,
        details: { updatedFields: Object.keys(input) },
      });

      return role;
    },

    /**
     * Delete a role
     */
    deleteRole: async (_: any, { id }: { id: string }, context: any) => {

      // Check for pending approval lock
      await assertEntityNotLocked("Role", id);

      const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.ROLE_DELETE,
        { id },
        context.adminUserId?.toString() ?? "",
        context.adminUser?.name ?? null,
        context.adminUser?.email ?? "",
        "Role",
        id
      );
      if (approvalCheck.approvalRequired) {
        throw new GraphQLError(approvalCheck.message!, {
          extensions: { code: "APPROVAL_REQUIRED", requestId: approvalCheck.approvalRequest._id.toString() },
        });
      }

      const roleId = parseInt(id);
      const existing = await prisma.role.findUnique({ where: { id: roleId } });
      if (!existing) {
        throw new GraphQLError("Role not found", { extensions: { code: "NOT_FOUND" } });
      }
      if (existing.isSystem) {
        throw new GraphQLError("System roles cannot be deleted", {
          extensions: { code: "FORBIDDEN" },
        });
      }

      // Check if any users are assigned to this role
      const assignedUsersCount = await prisma.adminWebUser.count({
        where: { roleId },
      });

      if (assignedUsersCount > 0) {
        throw new GraphQLError(`Cannot delete role: ${assignedUsersCount} users are currently assigned to it.`, {
          extensions: { code: "FORBIDDEN" },
        });
      }

      await prisma.role.delete({ where: { id: roleId } });

      await auditLogger.log({
        eventType: AuditEventType.ROLE_DELETED,
        userId: context.adminUserId,
        username: context.adminUser?.email,
        userType: AuditUserType.ADMIN,
        action: "delete",
        entityType: "role",
        entityId: id,
        entityName: existing.name,
        status: AuditStatus.SUCCESS,
      });

      return true;
    },
  },

  Role: {
    async approvalLock(parent: { id: string | number }, _: unknown, context: GraphQLContext) {
      const { getApprovalLockLoader } = await import("@/lib/graphql/dataloaders");
      return getApprovalLockLoader(context.loaders, "Role").load(String(parent.id));
    },

    /**
     * Resolve permissions field for Role type
     */
    permissions: async (role: any) => {
      // If permissions already loaded by include, just map them
      if (role.permissions && Array.isArray(role.permissions)) {
        return role.permissions.map((rp: any) => rp.permission);
      }

      // Otherwise fetch them
      const rolePerms = await prisma.rolePermission.findMany({
        where: { roleId: role.id },
        include: { permission: true },
      });

      return rolePerms.map((rp: any) => rp.permission);
    },
  },

  AdminWebUser: {
    /**
     * Resolve role field for AdminWebUser type
     */
    role: async (user: any) => {
      if (!user.roleId) {
        return null;
      }

      // If already loaded
      if (user.role) {
        return user.role;
      }

      return prisma.role.findUnique({
        where: { id: user.roleId },
        include: {
          permissions: {
            include: {
              permission: true,
            },
          },
        },
      });
    },
  },
};
