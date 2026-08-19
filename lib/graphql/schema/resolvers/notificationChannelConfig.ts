import { GraphQLError } from "graphql";
import { prisma } from "@/lib/db/prisma";
import { NotificationType } from "@prisma/client";
import type { GraphQLContext } from "@/lib/graphql/context";
import { ApprovalRequestType } from "@/lib/approval/types";
import { checkApprovalRequired } from "@/lib/approval/server-guard";

const ALL_NOTIFICATION_TYPES = Object.values(NotificationType).filter(
  (v): v is NotificationType => typeof v === "string"
);

const SECURITY_CRITICAL_TYPES = new Set<NotificationType>([
  NotificationType.SECURITY_ALERT,
  NotificationType.LOGIN_ALERT,
  NotificationType.NEW_DEVICE_ATTEMPT,
  NotificationType.DEVICE_APPROVED,
  NotificationType.DEVICE_DENIED,
]);

async function guardNotificationChannelConfigAction(
  payload: unknown,
  context: GraphQLContext
): Promise<void> {
  const approvalCheck = await checkApprovalRequired(
    ApprovalRequestType.NOTIFICATION_CHANNEL_CONFIG_UPDATE,
    payload,
    context.adminUserId!.toString(),
    context.adminUser?.name ?? null,
    context.adminUser?.email ?? "",
    "NotificationChannelConfig"
  );

  if (approvalCheck.approvalRequired) {
    throw new GraphQLError(approvalCheck.message!, {
      extensions: {
        code: "APPROVAL_REQUIRED",
        requestId: approvalCheck.approvalRequest._id.toString(),
      },
    });
  }
}

export const notificationChannelConfigResolvers = {
  Query: {
    notificationChannelConfigs: async () => {
      const existing = await prisma.notificationChannelConfig.findMany();
      const existingMap = new Map(existing.map((e) => [e.notificationType, e]));

      return ALL_NOTIFICATION_TYPES.map((notificationType) => {
        const row = existingMap.get(notificationType);
        return {
          id: row?.id ?? `default:${notificationType}`,
          notificationType,
          pushEnabled: row?.pushEnabled ?? true,
          smsEnabled: row?.smsEnabled ?? true,
          emailEnabled: row?.emailEnabled ?? true,
        };
      });
    },
  },
  Mutation: {
    updateNotificationChannelConfigs: async (
      _: unknown,
      { input }: { input: { entries: Array<{ notificationType: NotificationType; pushEnabled: boolean; smsEnabled: boolean; emailEnabled: boolean }> } },
      context: GraphQLContext
    ) => {
      for (const entry of input.entries) {
        if (
          SECURITY_CRITICAL_TYPES.has(entry.notificationType) &&
          !entry.pushEnabled &&
          !entry.smsEnabled &&
          !entry.emailEnabled
        ) {
          throw new GraphQLError(
            `At least one channel must remain enabled for ${entry.notificationType}`,
            { extensions: { code: "BAD_USER_INPUT" } }
          );
        }
      }

      await guardNotificationChannelConfigAction({ input }, context);

      const results = await Promise.all(
        input.entries.map((entry) =>
          prisma.notificationChannelConfig.upsert({
            where: { notificationType: entry.notificationType },
            create: {
              notificationType: entry.notificationType,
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

      return { success: true, configs: results };
    },
  },
};
