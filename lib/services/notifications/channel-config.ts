import { prisma } from "@/lib/db/prisma";
import { NotificationType } from "@prisma/client";

export interface NotificationChannelConfig {
  pushEnabled: boolean;
  smsEnabled: boolean;
  emailEnabled: boolean;
}

const DEFAULT_CONFIG: NotificationChannelConfig = {
  pushEnabled: true,
  smsEnabled: true,
  emailEnabled: true,
};

export async function getNotificationChannelConfig(
  type: NotificationType
): Promise<NotificationChannelConfig> {
  const row = await prisma.notificationChannelConfig.findUnique({
    where: { notificationType: type },
  });
  return row ? { pushEnabled: row.pushEnabled, smsEnabled: row.smsEnabled, emailEnabled: row.emailEnabled } : DEFAULT_CONFIG;
}
