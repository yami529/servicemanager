import { prisma } from "@/lib/db/prisma";
import { MobileUserContext } from "@prisma/client";
import { pubsub, EVENTS } from "../../pubsub";
import { publishAppStructureUpdate } from "../../publish-app-structure-update";
import { AuditStatus, AuditUserType, auditLogger, AuditEventType } from "@/lib/audit";
import { getApprovalConfig } from "@/lib/approval/config";
import { createRequest } from "@/lib/approval/service";
import { ApprovalRequestType } from "@/lib/approval/types";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { GraphQLError } from "graphql";
import { badInput, notFound } from "@/lib/graphql/errors";

type CreateAppScreenInput = {
  name: string;
  context: MobileUserContext;
  icon: string;
  order?: number;
  isActive?: boolean;
  isTesting?: boolean;
};

type UpdateAppScreenInput = {
  name?: string;
  icon?: string;
  order?: number;
  isActive?: boolean;
  isTesting?: boolean;
};

type CreateAppScreenPageInput = {
  name: string;
  icon: string;
  order?: number;
  isActive?: boolean;
  isTesting?: boolean;
  screenId: string;
};

type UpdateAppScreenPageInput = {
  name?: string;
  icon?: string;
  order?: number;
  isActive?: boolean;
  isTesting?: boolean;
};

export const appScreenResolvers = {
  Query: {
    async appScreens(
      _parent: unknown,
      args: {
        context?: MobileUserContext;
        page?: number;
        limit?: number;
      },
      graphqlContext?: any
    ) {
      const { context, page = 1, limit = 100 } = args;
      const skip = (page - 1) * limit;

      const where: any = {};
      if (context) where.context = context;

      // For mobile users, only return active screens
      const isMobileRequest = !graphqlContext?.adminUser && !graphqlContext?.adminId;
      if (isMobileRequest) {
        where.isActive = true;
      }

      const [screens, total] = await Promise.all([
        prisma.appScreen.findMany({
          where,
          include: {
            pages: {
              orderBy: { order: "asc" },
              ...(isMobileRequest ? { where: { isActive: true } } : {}),
            },
          },
          orderBy: [{ context: "asc" }, { order: "asc" }],
          skip,
          take: limit,
        }),
        prisma.appScreen.count({ where }),
      ]);

      return {
        screens: screens.map((screen: any) => ({
          ...screen,
          pages: screen.pages.map((page: any) => ({
            ...page,
            createdAt: page.createdAt.toISOString(),
            updatedAt: page.updatedAt.toISOString(),
          })),
          createdAt: screen.createdAt.toISOString(),
          updatedAt: screen.updatedAt.toISOString(),
        })),
        total,
      };
    },

    async appScreen(_parent: unknown, args: { id: string }, graphqlContext?: any) {
      const isMobileRequest = !graphqlContext?.adminUser && !graphqlContext?.adminId;
      
      const screen = await prisma.appScreen.findUnique({
        where: { id: args.id },
        include: {
          pages: {
            orderBy: { order: "asc" },
            ...(isMobileRequest ? { where: { isActive: true } } : {}),
          },
        },
      });

      if (!screen) notFound("App screen");

      // For mobile users, check if screen is active
      if (isMobileRequest && !screen.isActive) {
        notFound("App screen");
      }

      return {
        ...screen,
        pages: screen.pages.map((page: any) => ({
          ...page,
          createdAt: page.createdAt.toISOString(),
          updatedAt: page.updatedAt.toISOString(),
        })),
        createdAt: screen.createdAt.toISOString(),
        updatedAt: screen.updatedAt.toISOString(),
      };
    },

    async appScreenPages(_parent: unknown, args: { screenId: string }, graphqlContext?: any) {
      const isMobileRequest = !graphqlContext?.adminUser && !graphqlContext?.adminId;
      
      const where: any = { screenId: args.screenId };
      if (isMobileRequest) {
        where.isActive = true;
      }
      
      const pages = await prisma.appScreenPage.findMany({
        where,
        orderBy: { order: "asc" },
      });

      return pages.map((page: any) => ({
        ...page,
        createdAt: page.createdAt.toISOString(),
        updatedAt: page.updatedAt.toISOString(),
      }));
    },
  },

  Mutation: {
    async createAppScreen(
      _parent: unknown,
      args: { input: CreateAppScreenInput },
      context: any
    ) {
      const { input } = args;

      const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.APP_SCREEN_CREATE,
        args,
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

      // Check if name already exists for this context
      const existing = await prisma.appScreen.findUnique({
        where: {
          context_name: {
            context: input.context,
            name: input.name,
          },
        },
      });

      if (existing) {
        badInput(
          `Screen "${input.name}" already exists for ${input.context}`
        );
      }

      const screen = await prisma.appScreen.create({
        data: {
          name: input.name,
          context: input.context,
          icon: input.icon,
          order: input.order ?? 0,
          isActive: input.isActive ?? true,
          isTesting: input.isTesting ?? false,
        },
      });

      // Audit log
      auditLogger.log({
          eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
          userId: context.adminUserId,
          username: context.adminUser?.email,
          userType: context.adminUserId ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
          action: `Created app screen: ${screen.name} (${screen.context})`,
          entityType: "AppScreen",
          entityId: screen.id,
          entityName: screen.name,
          status: AuditStatus.SUCCESS
      });

      // Publish update to subscribers
      await publishAppStructureUpdate();

      return {
        ...screen,
        createdAt: screen.createdAt.toISOString(),
        updatedAt: screen.updatedAt.toISOString(),
      };
    },

    async updateAppScreen(
      _parent: unknown,
      args: { id: string; input: UpdateAppScreenInput },
      context: any
    ) {
      const { id, input } = args;

      const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.APP_SCREEN_UPDATE,
        args,
        context.adminUserId?.toString() ?? "",
        context.adminUser?.name ?? null,
        context.adminUser?.email ?? "",
        "AppScreen",
        id
      );
      if (approvalCheck.approvalRequired) {
        throw new GraphQLError(approvalCheck.message!, {
          extensions: { code: "APPROVAL_REQUIRED", requestId: approvalCheck.approvalRequest._id.toString() },
        });
      }

      // If updating name, check uniqueness
      if (input.name) {
        const screen = await prisma.appScreen.findUnique({
          where: { id },
        });

        if (!screen) notFound("App screen");

        const existing = await prisma.appScreen.findFirst({
          where: {
            context: screen.context,
            name: input.name,
            id: { not: id },
          },
        });

        if (existing) {
          badInput(`Screen "${input.name}" already exists for ${screen.context}`);
        }
      }

      const oldScreen = await prisma.appScreen.findUnique({ where: { id } });

      const updated = await prisma.appScreen.update({
        where: { id },
        data: {
          ...(input.name && { name: input.name }),
          ...(input.icon && { icon: input.icon }),
          ...(input.order !== undefined && { order: input.order }),
          ...(input.isActive !== undefined && { isActive: input.isActive }),
          ...(input.isTesting !== undefined && { isTesting: input.isTesting }),
        },
      });

      // Audit log
      auditLogger.log({
          eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
          userId: context.adminUserId,
          username: context.adminUser?.email,
          userType: context.adminUserId ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
          action: `Updated app screen: ${updated.name} (${updated.context})`,
          entityType: "AppScreen",
          entityId: id,
          entityName: updated.name,
          status: AuditStatus.SUCCESS,
          details: {
              oldValues: { name: oldScreen?.name, isActive: oldScreen?.isActive },
              newValues: { name: updated.name, isActive: updated.isActive }
          }
      });

      // Publish update to subscribers
      await publishAppStructureUpdate();

      return {
        ...updated,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      };
    },

    async deleteAppScreen(_parent: unknown, args: { id: string }, context: any) {
      const approvalCheck = await checkApprovalRequired(
        ApprovalRequestType.APP_SCREEN_DELETE,
        args,
        context.adminUserId?.toString() ?? "",
        context.adminUser?.name ?? null,
        context.adminUser?.email ?? "",
        "AppScreen",
        args.id
      );
      if (approvalCheck.approvalRequired) {
        throw new GraphQLError(approvalCheck.message!, {
          extensions: { code: "APPROVAL_REQUIRED", requestId: approvalCheck.approvalRequest._id.toString() },
        });
      }

      const oldScreen = await prisma.appScreen.findUnique({ where: { id: args.id } });
      
      await prisma.appScreen.delete({
        where: { id: args.id },
      });

      // Audit log
      if (oldScreen) {
          auditLogger.log({
              eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
              userId: context.adminUserId,
              username: context.adminUser?.email,
              userType: context.adminUserId ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
              action: `Deleted app screen: ${oldScreen.name} (${oldScreen.context})`,
              entityType: "AppScreen",
              entityId: args.id,
              entityName: oldScreen.name,
              status: AuditStatus.SUCCESS
          });
      }

      // Publish update to subscribers
      await publishAppStructureUpdate();

      return true;
    },

    async reorderAppScreens(
      _parent: unknown,
      args: { context: MobileUserContext; screenIds: string[] },
      graphqlContext: any
    ) {
      const { context, screenIds } = args;

      // Update order for each screen
      await Promise.all(
        screenIds.map((id, index) =>
          prisma.appScreen.update({
            where: { id },
            data: { order: index },
          })
        )
      );

      // Fetch updated screens
      const screens = await prisma.appScreen.findMany({
        where: { context },
        orderBy: { order: "asc" },
      });

      // Audit log
      auditLogger.log({
          eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
          userId: graphqlContext.adminUserId,
          username: graphqlContext.adminUser?.email,
          userType: graphqlContext.adminUserId ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
          action: `Reordered app screens for ${context}`,
          entityType: "AppScreen",
          status: AuditStatus.SUCCESS,
          details: { context, screenCount: screenIds.length }
      });

      // Publish update to subscribers
      await publishAppStructureUpdate();

      return screens.map((screen: any) => ({
        ...screen,
        createdAt: screen.createdAt.toISOString(),
        updatedAt: screen.updatedAt.toISOString(),
      }));
    },

    // Page mutations
    async createAppScreenPage(
      _parent: unknown,
      args: { input: CreateAppScreenPageInput },
      context: any
    ) {
      const { input } = args;

      // Check if page name already exists for this screen
      const existing = await prisma.appScreenPage.findUnique({
        where: {
          screenId_name: {
            screenId: input.screenId,
            name: input.name,
          },
        },
      });

      if (existing) {
        badInput(`Page "${input.name}" already exists for this screen`);
      }

      const screen = await prisma.appScreen.findUnique({ where: { id: input.screenId } });

      const page = await prisma.appScreenPage.create({
        data: {
          name: input.name,
          icon: input.icon,
          order: input.order ?? 0,
          isActive: input.isActive ?? true,
          isTesting: input.isTesting ?? false,
          screenId: input.screenId,
        },
      });

      // Audit log
      auditLogger.log({
          eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
          userId: context.adminUserId,
          username: context.adminUser?.email,
          userType: context.adminUserId ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
          action: `Created page ${page.name} for screen ${screen?.name || input.screenId}`,
          entityType: "AppScreenPage",
          entityId: page.id,
          entityName: page.name,
          status: AuditStatus.SUCCESS,
          details: { screenId: input.screenId }
      });

      // Publish update to subscribers
      await publishAppStructureUpdate();

      return {
        ...page,
        createdAt: page.createdAt.toISOString(),
        updatedAt: page.updatedAt.toISOString(),
      };
    },

    async updateAppScreenPage(
      _parent: unknown,
      args: { id: string; input: UpdateAppScreenPageInput },
      context: any
    ) {
      const { id, input } = args;

      // If updating name, check uniqueness
      if (input.name) {
        const page = await prisma.appScreenPage.findUnique({
          where: { id },
        });

        if (!page) notFound("App screen page");

        const existing = await prisma.appScreenPage.findFirst({
          where: {
            screenId: page.screenId,
            name: input.name,
            id: { not: id },
          },
        });

        if (existing) {
          badInput(`Page "${input.name}" already exists for this screen`);
        }
      }

      const oldPage = await prisma.appScreenPage.findUnique({ 
          where: { id },
          include: { screen: true }
      });

      const updated = await prisma.appScreenPage.update({
        where: { id },
        data: {
          ...(input.name && { name: input.name }),
          ...(input.icon && { icon: input.icon }),
          ...(input.order !== undefined && { order: input.order }),
          ...(input.isActive !== undefined && { isActive: input.isActive }),
          ...(input.isTesting !== undefined && { isTesting: input.isTesting }),
        },
      });

      // Audit log
      auditLogger.log({
          eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
          userId: context.adminUserId,
          username: context.adminUser?.email,
          userType: context.adminUserId ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
          action: `Updated page ${updated.name} on screen ${oldPage?.screen.name || 'unknown'}`,
          entityType: "AppScreenPage",
          entityId: id,
          entityName: updated.name,
          status: AuditStatus.SUCCESS,
          details: {
              oldValues: { name: oldPage?.name, isActive: oldPage?.isActive },
              newValues: { name: updated.name, isActive: updated.isActive }
          }
      });

      // Publish update to subscribers
      await publishAppStructureUpdate();

      return {
        ...updated,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      };
    },

    async deleteAppScreenPage(_parent: unknown, args: { id: string }, context: any) {
      const oldPage = await prisma.appScreenPage.findUnique({ 
          where: { id: args.id },
          include: { screen: true }
      });
      
      await prisma.appScreenPage.delete({
        where: { id: args.id },
      });

      // Audit log
      if (oldPage) {
          auditLogger.log({
              eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
              userId: context.adminUserId,
              username: context.adminUser?.email,
              userType: context.adminUserId ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
              action: `Deleted page ${oldPage.name} from screen ${oldPage.screen.name}`,
              entityType: "AppScreenPage",
              entityId: args.id,
              entityName: oldPage.name,
              status: AuditStatus.SUCCESS
          });
      }

      // Publish update to subscribers
      await publishAppStructureUpdate();

      return true;
    },

    async reorderAppScreenPages(
      _parent: unknown,
      args: { screenId: string; pageIds: string[] },
      context: any
    ) {
      const { screenId, pageIds } = args;

      // Update order for each page
      await Promise.all(
        pageIds.map((id, index) =>
          prisma.appScreenPage.update({
            where: { id },
            data: { order: index },
          })
        )
      );

      // Fetch updated pages
      const pages = await prisma.appScreenPage.findMany({
        where: { screenId },
        orderBy: { order: "asc" },
      });

      const screen = await prisma.appScreen.findUnique({ where: { id: screenId } });

      // Audit log
      auditLogger.log({
          eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
          userId: context.adminUserId,
          username: context.adminUser?.email,
          userType: context.adminUserId ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
          action: `Reordered pages on screen ${screen?.name || screenId}`,
          entityType: "AppScreen",
          status: AuditStatus.SUCCESS,
          details: { screenId, pageCount: pageIds.length }
      });

      // Publish update to subscribers
      await publishAppStructureUpdate();

      return pages.map((page: any) => ({
        ...page,
        createdAt: page.createdAt.toISOString(),
        updatedAt: page.updatedAt.toISOString(),
      }));
    },
  },

  AppScreenPage: {
    screen: async (parent: any) => {
      if (parent.screen) return parent.screen;

      const screen = await prisma.appScreen.findUnique({
        where: { id: parent.screenId },
      });

      if (!screen) notFound("App screen");

      return {
        ...screen,
        createdAt: screen.createdAt.toISOString(),
        updatedAt: screen.updatedAt.toISOString(),
      };
    },
  },

  Subscription: {
    appStructureUpdated: {
      subscribe: () => pubsub.asyncIterator(EVENTS.APP_STRUCTURE_UPDATED),
      resolve: (payload: any) => payload,
    },
  },
};
