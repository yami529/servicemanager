import { prisma } from "@/lib/db/prisma";
import { AuditStatus, AuditUserType, auditLogger, AuditEventType } from "@/lib/audit";
import { getApprovalConfig } from "@/lib/approval/config";
import { createRequest } from "@/lib/approval/service";
import { ApprovalRequestType } from "@/lib/approval/types";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { GraphQLError } from "graphql";
import { notFound } from "@/lib/graphql/errors";

type CreateFormInput = {
  name: string;
  description?: string;
  category?: string;
  schema: any;
  isActive?: boolean;
};

type UpdateFormInput = {
  name?: string;
  description?: string;
  category?: string;
  schema?: any;
  isActive?: boolean;
};

export const formsResolvers = {
  Query: {
    async forms(
      _parent: unknown,
      args: {
        isActive?: boolean;
        category?: string;
        page?: number;
        limit?: number;
      }
    ) {
      const { isActive, category, page = 1, limit = 10 } = args;
      const skip = (page - 1) * limit;

      const where: any = {};
      if (isActive !== undefined) where.isActive = isActive;
      if (category) where.category = category;

      const [forms, total] = await Promise.all([
        prisma.form.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
        }),
        prisma.form.count({ where }),
      ]);

      return {
        forms: forms.map((form: any) => ({
          ...form,
          createdAt: form.createdAt.toISOString(),
          updatedAt: form.updatedAt.toISOString(),
        })),
        total,
      };
    },

    async form(_parent: unknown, args: { id: string }) {
      const form = await prisma.form.findUnique({
        where: { id: args.id },
      });

      if (!form) notFound("Form");

      return {
        ...form,
        createdAt: form.createdAt.toISOString(),
        updatedAt: form.updatedAt.toISOString(),
      };
    },
  },

  Mutation: {
    async createForm(
      _parent: unknown,
      args: { input: CreateFormInput },
      context: any
    ) {
      const { input } = args;

      // Try to get user from context
      const userId = context.adminUserId || context.userId;

      const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.FORM_CREATE,
        { input, createdBy: userId },
        context.adminUserId?.toString() ?? "",
        context.adminUser?.name ?? null,
        context.adminUser?.email ?? "",
        undefined,
        undefined
      );
      if (approvalCheck.approvalRequired) {
        throw new GraphQLError(approvalCheck.message!, {
          extensions: { code: "APPROVAL_REQUIRED", requestId: approvalCheck.approvalRequest._id.toString() },
        });
      }

      const form = await prisma.form.create({
        data: {
          name: input.name,
          description: input.description,
          category: input.category,
          schema: input.schema,
          isActive: input.isActive ?? true,
          createdBy: userId,
        },
      });

      // Audit log
      auditLogger.log({
          eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
          userId: context.adminUserId,
          username: context.adminUser?.email,
          userType: context.adminUserId ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
          action: `Created form: ${form.name}`,
          entityType: "Form",
          entityId: form.id,
          entityName: form.name,
          status: AuditStatus.SUCCESS,
          details: { category: form.category }
      });

      return {
        ...form,
        createdAt: form.createdAt.toISOString(),
        updatedAt: form.updatedAt.toISOString(),
      };
    },

    async updateForm(
      _parent: unknown,
      args: { id: string; input: UpdateFormInput },
      context: any
    ) {
      const { id, input } = args;

      const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.FORM_UPDATE,
        args,
        context.adminUserId?.toString() ?? "",
        context.adminUser?.name ?? null,
        context.adminUser?.email ?? "",
        "Form",
        id
      );
      if (approvalCheck.approvalRequired) {
        throw new GraphQLError(approvalCheck.message!, {
          extensions: { code: "APPROVAL_REQUIRED", requestId: approvalCheck.approvalRequest._id.toString() },
        });
      }

      // Get old form for audit
      const oldForm = await prisma.form.findUnique({ where: { id } });

      const form = await prisma.form.update({
        where: { id },
        data: {
          ...(input.name && { name: input.name }),
          ...(input.description !== undefined && {
            description: input.description,
          }),
          ...(input.category !== undefined && { category: input.category }),
          ...(input.schema && { schema: input.schema }),
          ...(input.isActive !== undefined && { isActive: input.isActive }),
        },
      });

      // Audit log
      auditLogger.log({
          eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
          userId: context.adminUserId,
          username: context.adminUser?.email,
          userType: context.adminUserId ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
          action: `Updated form: ${form.name}`,
          entityType: "Form",
          entityId: id,
          entityName: form.name,
          status: AuditStatus.SUCCESS,
          details: {
              oldValues: { name: oldForm?.name, isActive: oldForm?.isActive },
              newValues: { name: form.name, isActive: form.isActive }
          }
      });

      return {
        ...form,
        createdAt: form.createdAt.toISOString(),
        updatedAt: form.updatedAt.toISOString(),
      };
    },

    async deleteForm(_parent: unknown, args: { id: string }, context: any) {
      const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.FORM_DELETE,
        args,
        context.adminUserId?.toString() ?? "",
        context.adminUser?.name ?? null,
        context.adminUser?.email ?? "",
        "Form",
        args.id
      );
      if (approvalCheck.approvalRequired) {
        throw new GraphQLError(approvalCheck.message!, {
          extensions: { code: "APPROVAL_REQUIRED", requestId: approvalCheck.approvalRequest._id.toString() },
        });
      }

      const oldForm = await prisma.form.findUnique({ where: { id: args.id } });
      
      await prisma.form.delete({
        where: { id: args.id },
      });

      // Audit log
      if (oldForm) {
          auditLogger.log({
              eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
              userId: context.adminUserId,
              username: context.adminUser?.email,
              userType: context.adminUserId ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
              action: `Deleted form: ${oldForm.name}`,
              entityType: "Form",
              entityId: args.id,
              entityName: oldForm.name,
              status: AuditStatus.SUCCESS
          });
      }

      return true;
    },

    async toggleFormActive(_parent: unknown, args: { id: string }, context: any) {
      const form = await prisma.form.findUnique({
        where: { id: args.id },
      });

      if (!form) notFound("Form");

      const updated = await prisma.form.update({
        where: { id: args.id },
        data: { isActive: !form.isActive },
      });

      // Audit log
      auditLogger.log({
          eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
          userId: context.adminUserId,
          username: context.adminUser?.email,
          userType: context.adminUserId ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
          action: `${updated.isActive ? 'Activated' : 'Deactivated'} form: ${form.name}`,
          entityType: "Form",
          entityId: args.id,
          entityName: form.name,
          status: AuditStatus.SUCCESS
      });

      return {
        ...updated,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      };
    },

    async duplicateForm(
      _parent: unknown,
      args: { id: string; name: string },
      context: any
    ) {
      const { id, name } = args;
      const userId = context.adminUserId || context.userId;

      const form = await prisma.form.findUnique({
        where: { id },
      });

      if (!form) notFound("Form");

      const newForm = await prisma.form.create({
        data: {
          name: name,
          description: form.description,
          category: form.category,
          schema: form.schema as any,
          isActive: false,
          createdBy: userId,
        },
      });

      // Audit log
      auditLogger.log({
          eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
          userId: context.adminUserId,
          username: context.adminUser?.email,
          userType: context.adminUserId ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
          action: `Duplicated form ${form.name} as ${newForm.name}`,
          entityType: "Form",
          entityId: newForm.id,
          entityName: newForm.name,
          status: AuditStatus.SUCCESS,
          details: { sourceFormId: id }
      });

      return {
        ...newForm,
        createdAt: newForm.createdAt.toISOString(),
        updatedAt: newForm.updatedAt.toISOString(),
      };
    },
  },
};
