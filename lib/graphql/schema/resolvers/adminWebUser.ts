import { prisma } from "@/lib/db/prisma";
import bcrypt from "bcryptjs";
import { updatePasswordWithHistory, PasswordReuseError } from "@/lib/auth/password-history";
import { generateToken } from "@/lib/auth/jwt";
import crypto from "crypto";
import { emailService } from "@/lib/services/email";
import path from "path";
import type { GraphQLContext } from "@/lib/graphql/context";
import { AuditStatus, AuditUserType, auditLogger, AuditEventType } from "@/lib/audit";
import { assertEntityNotLocked } from "@/lib/approval/check-lock";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { ApprovalRequestType } from "@/lib/approval/types";
import { GraphQLError } from "graphql";
import { badInput, notFound, unauthorized } from "@/lib/graphql/errors";
import { createAdminUserWithSetup } from "@/lib/services/admin-user-service";
import { ConfigurationService } from "@/lib/services/configuration-service";

interface AdminWebLoginInput {
  email: string;
  password: string;
}

interface AdminWebPasswordResetRequestInput {
  email: string;
}

interface AdminWebPasswordResetInput {
  token: string;
  newPassword: string;
}

interface AdminWebCreateUserInput {
  email: string;
  name: string;
  roleId: number;
}

function generateResetToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

async function sendPasswordResetEmail(email: string, name: string, token: string) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const resetUrl = `${appUrl}/reset-password?token=${token}`;

  await emailService.sendEmail({
    to: email,
    subject: "Reset Your FDH Bank Admin Panel Password",
    text: `
Hello ${name},

A password reset has been requested for your FDH Bank Admin Panel account.

Click the link below to reset your password:
${resetUrl}

This link will expire in 24 hours.

If you did not request this password reset, please ignore this email or contact support immediately.

Best regards,
FDH Bank Admin Team
    `,
    html: `
      <div style="font-family: 'Poppins', Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="text-align: center; margin-bottom: 30px; padding: 20px; background-color: #f8f9fa; border-radius: 10px;">
          <img src="cid:logo" alt="FDH Bank" style="width: 80px; height: auto; margin-bottom: 10px;" />
          <h1 style="color: #154E9E; margin: 10px 0 0 0;">FDH Bank</h1>
          <p style="color: #666; margin-top: 5px;">Admin Panel</p>
        </div>
        
        <div style="background-color: #f8f9fa; padding: 30px; border-radius: 10px;">
          <h2 style="color: #154E9E; margin-top: 0;">Password Reset Request</h2>
          <p style="color: #333; line-height: 1.6;">
            Hello <strong>${name}</strong>,
          </p>
          <p style="color: #333; line-height: 1.6;">
            A password reset has been requested for your FDH Bank Admin Panel account. Click the button below to choose a new password.
          </p>
          
          <div style="text-align: center; margin: 30px 0;">
            <a href="${resetUrl}" 
               style="display: inline-block; 
                      padding: 16px 40px; 
                      background-color: #f59e0b; 
                      color: white; 
                      text-decoration: none; 
                      border-radius: 50px; 
                      font-weight: 600;
                      font-size: 16px;
                      box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);">
              Reset Password
            </a>
          </div>
          
          <div style="background-color: white; padding: 20px; border-radius: 5px; margin: 20px 0;">
            <p style="color: #666; font-size: 14px; margin: 0; line-height: 1.6;">
              Or copy and paste this link into your browser:
            </p>
            <p style="color: #154E9E; font-size: 12px; word-break: break-all; margin: 10px 0 0 0;">
              ${resetUrl}
            </p>
          </div>
          
          <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #ddd;">
            <p style="color: #d97706; font-size: 13px; line-height: 1.6;">
              <strong>⚠️ Important Security Notice:</strong><br>
              This link will expire in 24 hours. If you did not request this password reset, please ignore this email or contact support immediately.
            </p>
          </div>
        </div>
        
        <div style="text-align: center; margin-top: 30px; color: #999; font-size: 12px;">
          <p>© ${new Date().getFullYear()} FDH Bank. All rights reserved.</p>
          <p>This is an automated message, please do not reply.</p>
        </div>
      </div>
    `,
    attachments: [
      {
        filename: "fdh-logo.png",
        path: path.join(
          process.cwd(),
          "public",
          "images",
          "logo",
          "BLUE PNG",
          "FDH LOGO-06.png"
        ),
        cid: "logo",
      },
    ],
  });
}

export const adminWebUserResolvers = {
  Query: {
    async adminWebUsers(
      _parent: unknown,
      args: { page?: number; pageSize?: number; search?: string },
      ctx: GraphQLContext
    ) {
      const page = Math.max(1, args.page ?? 1);
      const pageSize = Math.max(1, args.pageSize ?? 20);
      const skip = (page - 1) * pageSize;

      const where = args.search
        ? {
            OR: [
              { name: { contains: args.search, mode: "insensitive" as const } },
              { email: { contains: args.search, mode: "insensitive" as const } },
            ],
          }
        : {};

      const [users, total] = await Promise.all([
        prisma.adminWebUser.findMany({
          where,
          orderBy: { createdAt: "desc" },
          include: { role: true },
          skip,
          take: pageSize,
        }),
        prisma.adminWebUser.count({ where }),
      ]);

      return {
        data: users.map((user: any) => ({
          id: user.id,
          email: user.email,
          name: user.name,
          isActive: user.isActive,
          roleId: user.roleId,
          role: user.role,
          createdAt: user.createdAt.toISOString(),
          updatedAt: user.updatedAt.toISOString(),
          failedLoginAttempts: user.failedLoginAttempts ?? 0,
          lockedAt: user.lockedAt?.toISOString() ?? null,
        })),
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.ceil(total / pageSize),
        },
      };
    },
  },
  Mutation: {
    async adminWebLogin(
      _parent: unknown,
      args: { input: AdminWebLoginInput },
    ) {
      const { email, password } = args.input;

      const user = await prisma.adminWebUser.findUnique({
        where: { email },
      });

      if (!user) unauthorized();

      // Timing attack prevention
      if (!user.passwordHash) {
        await bcrypt.compare(
          password,
          "$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewY5GyYIBL0dKzGK",
        );
        unauthorized();
      }

      if (!user.isActive) {
        unauthorized();
      }

      const isValidPassword = await bcrypt.compare(
        password,
        user.passwordHash,
      );

      if (!isValidPassword) {
        badInput("Invalid credentials");
      }

      let passwordExpired = false;
      const expiryDays = await ConfigurationService.getPasswordExpiryDays();
      if (expiryDays > 0) {
        const lastChanged = user.passwordChangedAt;
        if (!lastChanged) {
          passwordExpired = true;
        } else {
          const daysSince = (Date.now() - lastChanged.getTime()) / 86_400_000;
          passwordExpired = daysSince > expiryDays;
        }
      }

      const token = generateToken({
        userId: user.id,
        username: user.email,
        context: "ADMIN_WEB",
        passwordExpired,
      });

      // Audit log successful admin login
      auditLogger.logLogin({
        userId: user.id,
        username: user.email,
        success: true,
        method: 'PASSWORD',
        userType: AuditUserType.ADMIN,
      });

      return {
        success: true,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          isActive: user.isActive,
          createdAt: user.createdAt.toISOString(),
          updatedAt: user.updatedAt.toISOString(),
          failedLoginAttempts: user.failedLoginAttempts ?? 0,
          lockedAt: user.lockedAt?.toISOString() ?? null,
        },
        token,
        message: "Login successful",
        passwordExpired,
      };
    },

    async adminWebCreateUser(
      _parent: unknown,
      args: { input: AdminWebCreateUserInput },
      ctx: GraphQLContext,
    ) {
      const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.ADMIN_USER_CREATE,
        args,
        ctx.adminUserId?.toString() ?? "",
        ctx.adminUser?.name ?? null,
        ctx.adminUser?.email ?? "",
        "AdminWebUser",
        undefined
      );
      if (approvalCheck.approvalRequired) {
        throw new GraphQLError(approvalCheck.message!, {
          extensions: { code: "APPROVAL_REQUIRED", requestId: approvalCheck.approvalRequest._id.toString() },
        });
      }

      const { email, name, roleId } = args.input;

      if (!email || !name) {
        badInput("Email and name are required");
      }

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        badInput("Invalid email format");
      }

      const result = await createAdminUserWithSetup({ email, name, roleId });

      if (!result.success) {
        badInput(result.message);
      }

      // Audit log admin user creation
      auditLogger.logAdminAction({
        adminId: ctx.auth?.userId || 0,
        adminUsername: ctx.auth?.username,
        action: 'Created admin user',
        entityType: 'AdminWebUser',
        entityId: result.user!.id.toString(),
        entityName: result.user!.email,
        details: { name },
      });

      // Override the event type to CREATED since logAdminAction defaults to UPDATED
      auditLogger.log({
          eventType: AuditEventType.ADMIN_USER_CREATED,
          userId: ctx.auth?.userId,
          username: ctx.auth?.username,
          userType: AuditUserType.ADMIN,
          action: `Created admin user: ${result.user!.email}`,
          entityType: 'AdminWebUser',
          entityId: result.user!.id.toString(),
          entityName: result.user!.email,
          status: AuditStatus.SUCCESS
      });

      return {
        success: true,
        message: "Admin user created successfully. Setup link sent via email.",
        emailSent: true,
        user: {
          id: result.user!.id,
          email: result.user!.email,
          name: result.user!.name,
          isActive: result.user!.isActive,
          createdAt: result.user!.createdAt.toISOString(),
          updatedAt: result.user!.updatedAt.toISOString(),
          failedLoginAttempts: result.user!.failedLoginAttempts ?? 0,
          lockedAt: result.user!.lockedAt?.toISOString() ?? null,
        },
      };
    },

    async adminWebSendPasswordResetLink(
      _parent: unknown,
      args: { userId: string },
      ctx: GraphQLContext,
    ) {
      const userId = parseInt(args.userId);
      if (isNaN(userId)) {
        badInput("Invalid user ID");
      }

      const targetUser = await prisma.adminWebUser.findUnique({
        where: { id: userId },
      });

      if (!targetUser) notFound("User");

      await prisma.adminWebPasswordResetToken.updateMany({
        where: {
          userId,
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: {
          expiresAt: new Date(),
        },
      });

      const token = generateResetToken();
      const expiresAt = new Date();
      expiresAt.setHours(expiresAt.getHours() + 24);

      await prisma.adminWebPasswordResetToken.create({
        data: {
          token,
          userId,
          expiresAt,
        },
      });

      try {
        await sendPasswordResetEmail(
          targetUser.email,
          targetUser.name || targetUser.email,
          token,
        );

        return {
          success: true,
          message: "Password reset link sent successfully.",
          emailSent: true,
        };
      } catch (emailError) {
        console.error("Failed to send password reset email:", emailError);

        await prisma.adminWebPasswordResetToken.delete({
          where: { token },
        });

        return {
          success: false,
          message: "Failed to send reset email. Please try again.",
          emailSent: false,
        };
      }
    },

    async adminWebRequestPasswordReset(
      _parent: unknown,
      args: { input: AdminWebPasswordResetRequestInput },
    ) {
      const { email } = args.input;
      const user = await prisma.adminWebUser.findUnique({ where: { email } });

      if (!user) {
        // Do not leak whether the email exists
        return true;
      }

      const rawToken = await bcrypt.genSalt(10);
      const expiresAt = new Date(Date.now() + 1000 * 60 * 60); // 1 hour

      await prisma.adminWebPasswordResetToken.create({
        data: {
          token: rawToken,
          userId: user.id,
          expiresAt,
        },
      });

      // TODO: integrate with real email delivery system.

      return true;
    },

    async adminWebResetPassword(
      _parent: unknown,
      args: { input: AdminWebPasswordResetInput },
    ) {
      const { token, newPassword } = args.input;

      const record = await prisma.adminWebPasswordResetToken.findUnique({
        where: { token },
        include: { user: true },
      });

      if (!record) unauthorized();
      if (!record.user) unauthorized();

      if (record.usedAt || record.expiresAt < new Date()) {
        unauthorized();
      }

      const isFirstTimeSetup = record.user.passwordHash === "";

      try {
        await updatePasswordWithHistory(record.userId, newPassword);
      } catch (err) {
        if (err instanceof PasswordReuseError) {
          throw new GraphQLError(err.message, {
            extensions: { code: "BAD_USER_INPUT" },
          });
        }
        throw err;
      }

      await prisma.adminWebPasswordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      });

      if (isFirstTimeSetup) {
        await prisma.adminWebUser.update({
          where: { id: record.userId },
          data: { isActive: true },
        });
      }

      return true;
    },

    async setAdminUserBranches(
      _: any,
      { userId, branchIds }: { userId: string; branchIds: string[] },
      context: GraphQLContext
    ) {
      const id = parseInt(userId, 10);
      if (isNaN(id)) throw badInput("Invalid user ID");

      // Check for pending approval lock on this user
      await assertEntityNotLocked("AdminWebUser", userId);

      const user = await prisma.adminWebUser.findUnique({ where: { id } });
      if (!user) throw notFound("Admin user");

      const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.ADMIN_USER_BRANCH_ASSIGN,
        { userId, branchIds },
        context.adminUserId?.toString() ?? "",
        context.adminUser?.name ?? null,
        context.adminUser?.email ?? "",
        "AdminWebUser",
        userId
      );
      if (approvalCheck.approvalRequired) {
        throw new GraphQLError(approvalCheck.message!, {
          extensions: { code: "APPROVAL_REQUIRED", requestId: approvalCheck.approvalRequest._id.toString() },
        });
      }

      return await prisma.adminWebUser.update({
        where: { id },
        data: { branches: { set: branchIds.map((branchId) => ({ id: branchId })) } },
        include: { branches: true },
      });
    },

    async adminWebUpdateUser(
      _parent: unknown,
      args: { id: string; input: { name?: string; roleId?: number; isActive?: boolean } },
      ctx: GraphQLContext,
    ) {
      // Check for pending approval lock
      await assertEntityNotLocked("AdminWebUser", args.id);

      const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.ADMIN_USER_UPDATE,
        args,
        ctx.adminUserId?.toString() ?? "",
        ctx.adminUser?.name ?? null,
        ctx.adminUser?.email ?? "",
        "AdminWebUser",
        args.id
      );
      if (approvalCheck.approvalRequired) {
        throw new GraphQLError(approvalCheck.message!, {
          extensions: { code: "APPROVAL_REQUIRED", requestId: approvalCheck.approvalRequest._id.toString() },
        });
      }

      const userId = parseInt(args.id, 10);
      const { name, roleId, isActive } = args.input;

      // Build update data object
      const updateData: any = {};
      if (name !== undefined) updateData.name = name;
      if (roleId !== undefined) updateData.roleId = roleId;
      if (isActive !== undefined) updateData.isActive = isActive;

      const user = await prisma.adminWebUser.update({
        where: { id: userId },
        data: updateData,
        include: { role: true },
      });

      await auditLogger.log({
        eventType: AuditEventType.ADMIN_USER_UPDATED,
        userId: ctx.adminUserId || ctx.adminUser?.id,
        username: ctx.adminUser?.email,
        userType: AuditUserType.ADMIN,
        action: "update",
        entityType: "admin_user",
        entityId: user.id.toString(),
        entityName: user.email,
        status: AuditStatus.SUCCESS,
        details: { updatedFields: Object.keys(updateData) },
      });

      return {
        id: user.id,
        email: user.email,
        name: user.name,
        isActive: user.isActive,
        roleId: user.roleId,
        role: user.role,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
        failedLoginAttempts: user.failedLoginAttempts ?? 0,
        lockedAt: user.lockedAt?.toISOString() ?? null,
      };
    },

    async adminWebUnlockUser(
      _parent: unknown,
      args: { id: string },
      ctx: GraphQLContext,
    ) {
      await assertEntityNotLocked("AdminWebUser", args.id);

      const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.ADMIN_USER_UNLOCK,
        args,
        ctx.adminUserId?.toString() ?? "",
        ctx.adminUser?.name ?? null,
        ctx.adminUser?.email ?? "",
        "AdminWebUser",
        args.id
      );
      if (approvalCheck.approvalRequired) {
        throw new GraphQLError(approvalCheck.message!, {
          extensions: { code: "APPROVAL_REQUIRED", requestId: approvalCheck.approvalRequest._id.toString() },
        });
      }

      const userId = parseInt(args.id, 10);

      const user = await prisma.adminWebUser.update({
        where: { id: userId },
        data: { failedLoginAttempts: 0, lockedAt: null },
        include: { role: true },
      });

      await auditLogger.log({
        eventType: AuditEventType.ADMIN_USER_UNLOCKED,
        userId: ctx.adminUserId || ctx.adminUser?.id,
        username: ctx.adminUser?.email,
        userType: AuditUserType.ADMIN,
        action: "unlock",
        entityType: "admin_user",
        entityId: user.id.toString(),
        entityName: user.email,
        status: AuditStatus.SUCCESS,
        details: {},
      });

      return {
        id: user.id,
        email: user.email,
        name: user.name,
        isActive: user.isActive,
        roleId: user.roleId,
        role: user.role,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
        lockedAt: user.lockedAt?.toISOString() ?? null,
        failedLoginAttempts: user.failedLoginAttempts,
      };
    },
  },

  AdminWebUser: {
    async approvalLock(parent: { id: string | number }, _: unknown, context: GraphQLContext) {
      const { getApprovalLockLoader } = await import("@/lib/graphql/dataloaders");
      return getApprovalLockLoader(context.loaders, "AdminWebUser").load(String(parent.id));
    },
    failedLoginAttempts: (parent: any) => parent.failedLoginAttempts ?? 0,
    lockedAt: (parent: any) => parent.lockedAt instanceof Date ? parent.lockedAt.toISOString() : (parent.lockedAt ?? null),
    hasPassword: (parent: any) => typeof parent.passwordHash === "string" && parent.passwordHash !== "",
  },
};

export const adminWebUserFieldResolvers = {
  AdminWebUser: {
    branches: async (parent: { id: number; branches?: any[] }) => {
      if (parent.branches) return parent.branches;
      const user = await prisma.adminWebUser.findUnique({
        where: { id: parent.id },
        include: { branches: true },
      });
      return user?.branches ?? [];
    },
  },
};
