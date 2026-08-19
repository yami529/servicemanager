import { prisma } from "@/lib/db/prisma";

export const loginAttemptResolvers = {
  Query: {
    async loginAttempts(
      _parent: unknown,
      args: {
        page?: number;
        pageSize?: number;
        search?: string;
        status?: string;
      }
    ) {
      const page = Math.max(1, args.page ?? 1);
      const pageSize = Math.max(1, args.pageSize ?? 20);
      const skip = (page - 1) * pageSize;

      const where: any = {};

      if (args.status) {
        where.status = args.status;
      }

      if (args.search) {
        where.username = {
          contains: args.search,
          mode: "insensitive",
        };
      }

      const [attempts, total] = await Promise.all([
        prisma.deviceLoginAttempt.findMany({
          where,
          include: {
            mobileUser: {
              select: {
                id: true,
                username: true,
                phoneNumber: true,
                customerNumber: true,
                context: true,
              },
            },
          },
          orderBy: {
            attemptedAt: "desc",
          },
          take: pageSize,
          skip,
        }),
        prisma.deviceLoginAttempt.count({ where }),
      ]);

      return {
        data: attempts.map((attempt: any) => ({
          ...attempt,
          attemptedAt: attempt.attemptedAt.toISOString(),
          otpSentAt: attempt.otpSentAt?.toISOString(),
          otpExpiresAt: attempt.otpExpiresAt?.toISOString(),
          otpVerifiedAt: attempt.otpVerifiedAt?.toISOString(),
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
};
