import { AuditStatus, AuditUserType } from '@/types/enums';
import { GraphQLError } from "graphql";
import { GraphQLContext } from "../../context";
import { prisma } from "@/lib/db/prisma";
import { ScheduledPaymentStatus, TransactionType } from "@prisma/client";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { getRegionCurrency } from "@/lib/config/region-config";
import { BillerCacheService } from "@/lib/services/billers/biller-cache-service";

export const scheduledPaymentResolvers = {
    Query: {
        /**
         * Get all scheduled payments for the authenticated user
         */
        async myScheduledPayments(
            _: unknown,
            { status }: { status?: ScheduledPaymentStatus },
            context: GraphQLContext
        ) {
            return prisma.scheduledPayment.findMany({
                where: {
                    mobileUserId: context.user!.id,
                    ...(status && { status }),
                },
                orderBy: { scheduledFor: "asc" },
                take: 100,
            });
        },

        /**
         * Get a single scheduled payment by ID
         */
        async myScheduledPayment(
            _: unknown,
            { id }: { id: string },
            context: GraphQLContext
        ) {
            const payment = await prisma.scheduledPayment.findUnique({
                where: { id },
            });

            if (!payment || payment.mobileUserId !== context.user!.id) {
                return null;
            }

            return payment;
        },

        /**
         * Get upcoming scheduled payments for home page shortcut
         */
        async myUpcomingScheduledPayments(
            _: unknown,
            { limit = 5 }: { limit?: number },
            context: GraphQLContext
        ) {
            return prisma.scheduledPayment.findMany({
                where: {
                    mobileUserId: context.user!.id,
                    status: AuditStatus.PENDING,
                    scheduledFor: { gte: new Date() },
                },
                orderBy: { scheduledFor: "asc" },
                take: limit,
            });
        },

        /**
         * Admin: Get all scheduled payments with filtering
         */
        async scheduledPayments(
            _: unknown,
            {
                mobileUserId,
                status,
                paymentType,
                page = 1,
                pageSize = 20,
                dateFrom,
                dateTo,
            }: {
                mobileUserId?: number;
                status?: ScheduledPaymentStatus;
                paymentType?: string;
                page?: number;
                pageSize?: number;
                dateFrom?: string;
                dateTo?: string;
            }
        ) {
            const where: any = {
                ...(mobileUserId && { mobileUserId }),
                ...(status && { status }),
                ...(paymentType && { paymentType: paymentType as any }),
            };

            if (dateFrom || dateTo) {
                where.createdAt = {};
                if (dateFrom) {
                    where.createdAt.gte = new Date(dateFrom);
                }
                if (dateTo) {
                    where.createdAt.lte = new Date(dateTo);
                }
            }

            const [items, totalCount] = await Promise.all([
                prisma.scheduledPayment.findMany({
                    where,
                    orderBy: { createdAt: "desc" },
                    skip: (page - 1) * pageSize,
                    take: pageSize,
                    include: {
                        mobileUser: {
                            include: {
                                profile: true,
                            },
                        },
                    },
                }),
                prisma.scheduledPayment.count({ where }),
            ]);

            return { items, totalCount };
        },

        /**
         * Admin: Get a single scheduled payment by ID
         */
        async scheduledPayment(_: unknown, { id }: { id: string }) {
            return prisma.scheduledPayment.findUnique({
                where: { id },
                include: {
                    mobileUser: {
                        include: {
                            profile: true,
                        },
                    },
                },
            });
        },
    },

    Mutation: {
        /**
         * Create a scheduled transfer
         */
        async createScheduledTransfer(
            _: unknown,
            {
                input,
            }: {
                input: {
                    name: string;
                    transferType: string;
                    fromAccountNumber: string;
                    toAccountNumber: string;
                    bankCode?: string;
                    bankName?: string;
                    amount: string;
                    currency?: string;
                    description?: string;
                    scheduledFor: Date;
                };
            },
            context: GraphQLContext
        ) {
            const regionCurrency = getRegionCurrency(await ConfigurationService.getRegion());

            // Validate scheduledFor is in the future
            const scheduledDate = new Date(input.scheduledFor);
            if (scheduledDate <= new Date()) {
                throw new GraphQLError("Scheduled date must be in the future", {
                    extensions: { code: "BAD_USER_INPUT" },
                });
            }

            // Verify user owns the source account
            const account = await prisma.mobileUserAccount.findFirst({
                where: {
                    mobileUserId: context.user!.id,
                    accountNumber: input.fromAccountNumber,
                },
            });

            if (!account) {
                throw new GraphQLError("Source account not found", {
                    extensions: { code: "BAD_USER_INPUT" },
                });
            }

            return prisma.scheduledPayment.create({
                data: {
                    mobileUserId: context.user!.id,
                    paymentType: TransactionType.TRANSFER,
                    name: input.name,
                    transferType: input.transferType as any,
                    fromAccountNumber: input.fromAccountNumber,
                    toAccountNumber: input.toAccountNumber,
                    bankCode: input.bankCode,
                    bankName: input.bankName,
                    amount: input.amount,
                    currency: input.currency || regionCurrency,
                    description: input.description,
                    scheduledFor: scheduledDate,
                    status: ScheduledPaymentStatus.PENDING,
                },
            });
        },

        /**
         * Create a scheduled bill payment
         */
        async createScheduledBillPayment(
            _: unknown,
            {
                input,
            }: {
                input: {
                    name: string;
                    billerType: string;
                    fromAccountNumber: string;
                    billerAccountNumber: string;
                    amount: string;
                    currency?: string;
                    description?: string;
                    scheduledFor: Date;
                };
            },
            context: GraphQLContext
        ) {
            const regionCurrency = getRegionCurrency(await ConfigurationService.getRegion());

            // Validate scheduledFor is in the future
            const scheduledDate = new Date(input.scheduledFor);
            if (scheduledDate <= new Date()) {
                throw new GraphQLError("Scheduled date must be in the future", {
                    extensions: { code: "BAD_USER_INPUT" },
                });
            }

            // Verify user owns the source account
            const account = await prisma.mobileUserAccount.findFirst({
                where: {
                    mobileUserId: context.user!.id,
                    accountNumber: input.fromAccountNumber,
                },
            });

            if (!account) {
                throw new GraphQLError("Source account not found", {
                    extensions: { code: "BAD_USER_INPUT" },
                });
            }

            return prisma.scheduledPayment.create({
                data: {
                    mobileUserId: context.user!.id,
                    paymentType: TransactionType.BILL_PAYMENT,
                    name: input.name,
                    billerType: input.billerType,
                    fromAccountNumber: input.fromAccountNumber,
                    billerAccountNumber: input.billerAccountNumber,
                    amount: input.amount,
                    currency: input.currency || regionCurrency,
                    description: input.description,
                    scheduledFor: scheduledDate,
                    status: ScheduledPaymentStatus.PENDING,
                },
            });
        },

        /**
         * Cancel a scheduled payment
         */
        async cancelScheduledPayment(
            _: unknown,
            { id }: { id: string },
            context: GraphQLContext
        ) {
            const payment = await prisma.scheduledPayment.findUnique({
                where: { id },
            });

            if (!payment) {
                throw new GraphQLError("Scheduled payment not found", {
                    extensions: { code: "NOT_FOUND" },
                });
            }

            if (payment.mobileUserId !== context.user!.id) {
                throw new GraphQLError("Not authorized", {
                    extensions: { code: "FORBIDDEN" },
                });
            }

            if (payment.status !== AuditStatus.PENDING) {
                throw new GraphQLError("Can only cancel pending payments", {
                    extensions: { code: "BAD_USER_INPUT" },
                });
            }

            return prisma.scheduledPayment.update({
                where: { id },
                data: { status: ScheduledPaymentStatus.CANCELLED },
            });
        },
    },

    // Field resolvers
    ScheduledPayment: {
        async billerName(parent: any) {
            if (!parent.billerType) return null;
            const billerRecord = await BillerCacheService.getBySlug(parent.billerType);
            return billerRecord?.name || parent.billerType;
        },
    },
};
