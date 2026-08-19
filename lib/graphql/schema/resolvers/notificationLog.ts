import { prisma } from "@/lib/db/prisma";
import { NotificationStatus, Prisma } from "@prisma/client";

function getCurrentMonthRange() {
  const now = new Date();
  return {
    from: new Date(now.getFullYear(), now.getMonth(), 1),
    to: new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999),
  };
}

function parseDateRange(startDate?: string, endDate?: string) {
  const { from, to } = getCurrentMonthRange();
  return {
    gte: startDate ? new Date(startDate) : from,
    lte: endDate ? new Date(`${endDate}T23:59:59.999Z`) : to,
  };
}

function buildPagination(args: { page?: number; pageSize?: number }, total: number) {
  const page = Math.max(1, args.page ?? 1);
  const pageSize = Math.max(1, args.pageSize ?? 20);
  return {
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize) || 0,
  };
}

export const notificationLogResolvers = {
  Query: {
    notificationLogSummary: async () => {
      const { from, to } = getCurrentMonthRange();
      const dateWhere = { createdAt: { gte: from, lte: to } };

      const [pushTotal, pushSent, pushFailed] = await Promise.all([
        prisma.pushNotification.count({ where: dateWhere }),
        prisma.pushNotification.count({
          where: {
            ...dateWhere,
            status: { in: [NotificationStatus.SENT, NotificationStatus.DELIVERED, NotificationStatus.READ] },
          },
        }),
        prisma.pushNotification.count({
          where: { ...dateWhere, status: NotificationStatus.FAILED },
        }),
      ]);

      const [smsTotal, smsSent, smsFailed] = await Promise.all([
        prisma.sMSNotification.count({ where: dateWhere }),
        prisma.sMSNotification.count({ where: { ...dateWhere, status: "sent" } }),
        prisma.sMSNotification.count({ where: { ...dateWhere, status: "failed" } }),
      ]);

      const [emailTotal, emailSent, emailFailed] = await Promise.all([
        prisma.emailLog.count({ where: dateWhere }),
        prisma.emailLog.count({ where: { ...dateWhere, status: "sent" } }),
        prisma.emailLog.count({ where: { ...dateWhere, status: "failed" } }),
      ]);

      return {
        push: { total: pushTotal, sent: pushSent, failed: pushFailed },
        sms: { total: smsTotal, sent: smsSent, failed: smsFailed },
        email: { total: emailTotal, sent: emailSent, failed: emailFailed },
      };
    },

    pushNotificationLogs: async (_: unknown, args: any) => {
      const page = Math.max(1, args.page ?? 1);
      const pageSize = Math.max(1, args.pageSize ?? 20);
      const skip = (page - 1) * pageSize;

      const where: Prisma.PushNotificationWhereInput = {
        createdAt: parseDateRange(args.startDate, args.endDate),
      };
      if (args.status) where.status = args.status as NotificationStatus;
      if (args.search) {
        where.OR = [
          { title: { contains: args.search, mode: "insensitive" } },
          { body: { contains: args.search, mode: "insensitive" } },
        ];
      }

      const [rows, total] = await Promise.all([
        prisma.pushNotification.findMany({
          where,
          include: { mobileUser: { select: { id: true, username: true, phoneNumber: true } } },
          orderBy: { createdAt: "desc" },
          take: pageSize,
          skip,
        }),
        prisma.pushNotification.count({ where }),
      ]);

      return {
        data: rows.map((r: any) => ({
          ...r,
          sentAt: r.sentAt?.toISOString(),
          deliveredAt: r.deliveredAt?.toISOString(),
          readAt: r.readAt?.toISOString(),
          failedAt: r.failedAt?.toISOString(),
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        })),
        pagination: buildPagination(args, total),
      };
    },

    smsNotificationLogs: async (_: unknown, args: any) => {
      const page = Math.max(1, args.page ?? 1);
      const pageSize = Math.max(1, args.pageSize ?? 20);
      const skip = (page - 1) * pageSize;

      const where: Prisma.SMSNotificationWhereInput = {
        createdAt: parseDateRange(args.startDate, args.endDate),
      };
      if (args.status) where.status = args.status;
      if (args.search) {
        where.OR = [
          { msisdn: { contains: args.search, mode: "insensitive" } },
          { message: { contains: args.search, mode: "insensitive" } },
        ];
      }

      const [rows, total] = await Promise.all([
        prisma.sMSNotification.findMany({
          where,
          orderBy: { createdAt: "desc" },
          take: pageSize,
          skip,
        }),
        prisma.sMSNotification.count({ where }),
      ]);

      return {
        data: rows.map((r: any) => ({
          ...r,
          sentAt: r.sentAt?.toISOString(),
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        })),
        pagination: buildPagination(args, total),
      };
    },

    emailNotificationLogs: async (_: unknown, args: any) => {
      const page = Math.max(1, args.page ?? 1);
      const pageSize = Math.max(1, args.pageSize ?? 20);
      const skip = (page - 1) * pageSize;

      const where: Prisma.EmailLogWhereInput = {
        createdAt: parseDateRange(args.startDate, args.endDate),
      };
      if (args.status) where.status = args.status;
      if (args.search) {
        where.OR = [
          { to: { contains: args.search, mode: "insensitive" } },
          { subject: { contains: args.search, mode: "insensitive" } },
        ];
      }

      const [rows, total] = await Promise.all([
        prisma.emailLog.findMany({
          where,
          orderBy: { createdAt: "desc" },
          take: pageSize,
          skip,
        }),
        prisma.emailLog.count({ where }),
      ]);

      return {
        data: rows.map((r: any) => ({
          ...r,
          sentAt: r.sentAt?.toISOString(),
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        })),
        pagination: buildPagination(args, total),
      };
    },
  },
};
