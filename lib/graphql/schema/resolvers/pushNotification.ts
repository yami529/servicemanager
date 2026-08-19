import { prisma } from "@/lib/db/prisma";
import type { GraphQLContext } from "@/lib/graphql/context";
import { PushNotificationService } from "@/lib/services/push-notification";
import { badInput, notFound } from "@/lib/graphql/errors";
import {
  notificationEvents,
  type NotificationPublishedPayload,
} from "@/lib/events/notification-events";

// Mirrors the derivation in lib/services/push-notification.ts's `send()`,
// which computes these same two values from actionData for the live FCM
// payload but never persists them. Deriving them here at query time keeps
// actionData as the single source of truth and works retroactively on
// existing notifications with no migration.
export const pushNotificationFieldResolvers = {
  PushNotification: {
    subType: (parent: { actionData?: any }) =>
      parent.actionData?.subType ?? parent.actionData?.alertType ?? null,
    category: (parent: { actionData?: any }) =>
      parent.actionData?.category ?? null,
  },
};

export const pushNotificationResolvers = {
  Query: {
    // Get current user's notifications
    async myNotifications(
      _: unknown,
      args: {
        type?: string;
        page?: number;
        pageSize?: number;
      },
      context: GraphQLContext
    ) {
      const page = args.page || 1;
      const pageSize = args.pageSize || 20;
      const skip = (page - 1) * pageSize;

      const where: any = {
        mobileUserId: context.userId,
      };

      if (args.type) {
        where.type = args.type;
      }

      const [items, totalCount] = await Promise.all([
        prisma.pushNotification.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip,
          take: pageSize,
        }),
        prisma.pushNotification.count({ where }),
      ]);

      return {
        items: items.map((item: any) => ({
          ...item,
          sentAt: item.sentAt?.toISOString(),
          deliveredAt: item.deliveredAt?.toISOString(),
          readAt: item.readAt?.toISOString(),
          createdAt: item.createdAt.toISOString(),
        })),
        totalCount,
        page,
        pageSize,
        totalPages: Math.ceil(totalCount / pageSize),
      };
    },

    // Get unread notification count
    async unreadNotificationCount(_: unknown, __: unknown, context: GraphQLContext) {
      return await prisma.pushNotification.count({
        where: {
          mobileUserId: context.userId,
          status: { not: "READ" },
        },
      });
    },
  },

  Mutation: {
    // Register device for push notifications
    async registerDeviceForPush(
      _: unknown,
      args: {
        fcmToken: string;
        deviceId: string;
      },
      context: GraphQLContext
    ) {
      // Update device with FCM token
      const updated = await prisma.mobileDevice.updateMany({
        where: {
          mobileUserId: context.userId,
          deviceId: args.deviceId,
        },
        data: {
          fcmToken: args.fcmToken,
          fcmTokenUpdatedAt: new Date(),
          pushEnabled: true,
        },
      });

      if (updated.count === 0) {
        notFound("Device");
      }

      return true;
    },

    // Unregister device from push notifications
    async unregisterDeviceFromPush(
      _: unknown,
      args: { deviceId: string },
      context: GraphQLContext
    ) {
      const updated = await prisma.mobileDevice.updateMany({
        where: {
          mobileUserId: context.userId,
          deviceId: args.deviceId,
        },
        data: {
          fcmToken: null,
          pushEnabled: false,
        },
      });

      if (updated.count === 0) {
        notFound("Device");
      }

      return true;
    },

    // Test push notification
    async testPushNotification(
      _: unknown,
      args: { deviceId?: string },
      context: GraphQLContext
    ) {
      await PushNotificationService.sendTestNotification(
        context.userId!,
        args.deviceId
      );

      return true;
    },

    // Mark notification as read
    async markNotificationAsRead(
      _: unknown,
      args: { id: string },
      context: GraphQLContext
    ) {
      await prisma.pushNotification.update({
        where: {
          id: args.id,
          mobileUserId: context.userId,
        },
        data: {
          status: "READ",
          readAt: new Date(),
        },
      });

      return true;
    },

    // Mark all notifications as read
    async markAllNotificationsAsRead(
      _: unknown,
      __: unknown,
      context: GraphQLContext
    ) {
      await prisma.pushNotification.updateMany({
        where: {
          mobileUserId: context.userId,
          status: { not: "READ" },
        },
        data: {
          status: "READ",
          readAt: new Date(),
        },
      });

      return true;
    },

    // Delete a notification
    async deleteNotification(
      _: unknown,
      args: { id: string },
      context: GraphQLContext
    ) {
      await prisma.pushNotification.delete({
        where: {
          id: args.id,
          mobileUserId: context.userId,
        },
      });

      return true;
    },

    // Admin-only: test push notification for a specific user/device
    async adminTestPushNotification(
      _: unknown,
      args: { userId: string; deviceId?: string },
      context: GraphQLContext
    ) {
      const userId = Number(args.userId);
      if (!Number.isFinite(userId)) {
        badInput("Invalid userId");
      }

      if (args.deviceId) {
        const device = await prisma.mobileDevice.findFirst({
          where: {
            mobileUserId: userId,
            deviceId: args.deviceId,
          },
          select: { id: true },
        });

        if (!device) {
          notFound("Device");
        }
      }

      const result = await PushNotificationService.sendTestNotification(
        userId,
        args.deviceId
      );

      return !!result?.success;
    },
  },
  Subscription: {
    notificationReceived: {
      subscribe: (_: unknown, _args: unknown, ctx: GraphQLContext) => {
        const userId = ctx.mobileUser!.id;

        return (async function* () {
          const queue: any[] = [];
          let resolveNext: ((value: any) => void) | null = null;

          const handler = (payload: NotificationPublishedPayload) => {
            if (payload.userId !== userId) return;
            if (resolveNext) {
              resolveNext(payload.notification);
              resolveNext = null;
            } else {
              queue.push(payload.notification);
            }
          };

          const unsubscribe = await notificationEvents.subscribe(userId, handler);

          try {
            while (true) {
              let notification: any;
              if (queue.length > 0) {
                notification = queue.shift();
              } else {
                notification = await new Promise((resolve) => {
                  resolveNext = resolve;
                });
              }
              yield { notificationReceived: notification };
            }
          } finally {
            unsubscribe();
          }
        })();
      },
    },
  },
};
