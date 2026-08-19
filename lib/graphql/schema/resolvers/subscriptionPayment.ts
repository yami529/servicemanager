import { GraphQLError } from "graphql";
import { GraphQLContext } from "../../context";
import { prisma } from "@/lib/db/prisma";
import {
    SubscriptionStatus,
    RecurrenceFrequency,
    TransactionType
} from "@prisma/client";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { getRegionCurrency } from "@/lib/config/region-config";
import { BillerCacheService } from "@/lib/services/billers/biller-cache-service";

/**
 * Calculate the next execution date based on frequency
 */
function calculateNextExecutionDate(startDate: Date, frequency: RecurrenceFrequency): Date {
    const next = new Date(startDate);

    switch (frequency) {
        case RecurrenceFrequency.DAILY:
            next.setDate(next.getDate() + 1);
            break;
        case RecurrenceFrequency.WEEKLY:
            next.setDate(next.getDate() + 7);
            break;
        case RecurrenceFrequency.BIWEEKLY:
            next.setDate(next.getDate() + 14);
            break;
        case RecurrenceFrequency.MONTHLY:
            next.setMonth(next.getMonth() + 1);
            break;
        case RecurrenceFrequency.QUARTERLY:
            next.setMonth(next.getMonth() + 3);
            break;
        case RecurrenceFrequency.YEARLY:
            next.setFullYear(next.getFullYear() + 1);
            break;
        default:
            next.setMonth(next.getMonth() + 1);
    }

    return next;
}

export const subscriptionPaymentResolvers = {
    Query: {
        // Get all subscriptions for the authenticated user
        mySubscriptions(
            _: unknown,
            { status }: { status?: SubscriptionStatus },
            context: GraphQLContext
        ) {
            return prisma.subscription.findMany({
                where: {
                    mobileUserId: context.user!.id,
                    ...(status ? { status } : {}),
                },
                orderBy: { createdAt: "desc" },
            });
        },

        // Get a single subscription by ID
        async mySubscription(
            _: unknown,
            { id }: { id: string },
            context: GraphQLContext
        ) {
            const subscription = await prisma.subscription.findFirst({
                where: {
                    id,
                    mobileUserId: context.user!.id,
                },
            });

            if (!subscription) {
                throw new GraphQLError("Subscription not found", {
                    extensions: { code: "NOT_FOUND" },
                });
            }

            return subscription;
        },

        // Get active subscriptions for home page shortcut
        myActiveSubscriptions(
            _: unknown,
            { limit = 5 }: { limit?: number },
            context: GraphQLContext
        ) {
            return prisma.subscription.findMany({
                where: {
                    mobileUserId: context.user!.id,
                    status: "ACTIVE" as any,
                },
                orderBy: { nextExecutionDate: "asc" },
                take: limit,
            });
        },

        // Get execution history for a subscription
        async subscriptionExecutions(
            _: unknown,
            { subscriptionId, limit = 20 }: { subscriptionId: string; limit?: number },
            context: GraphQLContext
        ) {
            // Verify subscription belongs to user
            const subscription = await prisma.subscription.findFirst({
                where: {
                    id: subscriptionId,
                    mobileUserId: context.user!.id,
                },
            });

            if (!subscription) {
                throw new GraphQLError("Subscription not found", {
                    extensions: { code: "NOT_FOUND" },
                });
            }

            return prisma.subscriptionExecution.findMany({
                where: { subscriptionId },
                orderBy: { executedAt: "desc" },
                take: limit,
            });
        },

        // Admin: Get all subscriptions with filtering
        async subscriptions(
            _: unknown,
            {
                mobileUserId,
                status,
                paymentType,
                page = 1,
                pageSize = 20,
            }: {
                mobileUserId?: number;
                status?: SubscriptionStatus;
                paymentType?: string;
                page?: number;
                pageSize?: number;
            }
        ) {
            const where = {
                ...(mobileUserId ? { mobileUserId } : {}),
                ...(status ? { status } : {}),
                ...(paymentType ? { paymentType: paymentType as TransactionType } : {}),
            };

            const [items, totalCount] = await Promise.all([
                prisma.subscription.findMany({
                    where,
                    orderBy: { createdAt: "desc" },
                    skip: (page - 1) * pageSize,
                    take: pageSize,
                    include: {
                        mobileUser: {
                            include: { profile: true },
                        },
                    },
                }),
                prisma.subscription.count({ where }),
            ]);

            return { items, totalCount };
        },

        // Admin: Get a single subscription by ID
        subscription(_: unknown, { id }: { id: string }) {
            return prisma.subscription.findUnique({
                where: { id },
                include: {
                    mobileUser: {
                        include: { profile: true },
                    },
                    executions: {
                        orderBy: { executedAt: "desc" },
                        take: 10,
                    },
                },
            });
        },
    },

    Mutation: {
        // Create a subscription transfer
        async createSubscriptionTransfer(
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
                    frequency: RecurrenceFrequency;
                    startDate: Date;
                    endDate?: Date;
                };
            },
            context: GraphQLContext
        ) {
            const regionCurrency = getRegionCurrency(await ConfigurationService.getRegion());
            const startDate = new Date(input.startDate);
            const now = new Date();

            // If start date is in the past, set to now
            const effectiveStartDate = startDate < now ? now : startDate;

            // Calculate first execution date
            const nextExecutionDate = effectiveStartDate;

            return prisma.subscription.create({
                data: {
                    mobileUserId: context.user!.id,
                    paymentType: TransactionType.TRANSFER,
                    name: input.name,
                    transferType: input.transferType as any,
                    fromAccountNumber: input.fromAccountNumber,
                    toAccountNumber: input.toAccountNumber,
                    bankCode: input.bankCode,
                    bankName: input.bankName,
                    amount: parseFloat(input.amount),
                    currency: input.currency || regionCurrency,
                    description: input.description,
                    frequency: input.frequency,
                    startDate: effectiveStartDate,
                    endDate: input.endDate ? new Date(input.endDate) : null,
                    nextExecutionDate,
                    status: "ACTIVE" as any,
                },
            });
        },

        // Create a subscription bill payment
        async createSubscriptionBillPayment(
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
                    frequency: RecurrenceFrequency;
                    startDate: Date;
                    endDate?: Date;
                };
            },
            context: GraphQLContext
        ) {
            const regionCurrency = getRegionCurrency(await ConfigurationService.getRegion());
            const startDate = new Date(input.startDate);
            const now = new Date();
            const effectiveStartDate = startDate < now ? now : startDate;
            const nextExecutionDate = effectiveStartDate;

            return prisma.subscription.create({
                data: {
                    mobileUserId: context.user!.id,
                    paymentType: TransactionType.AIRTIME as any,
                    name: input.name,
                    billerType: input.billerType,
                    fromAccountNumber: input.fromAccountNumber,
                    billerAccountNumber: input.billerAccountNumber,
                    amount: parseFloat(input.amount),
                    currency: input.currency || regionCurrency,
                    description: input.description,
                    frequency: input.frequency,
                    startDate: effectiveStartDate,
                    endDate: input.endDate ? new Date(input.endDate) : null,
                    nextExecutionDate,
                    status: "ACTIVE" as any,
                },
            });
        },

        // Pause a subscription
        async pauseSubscription(
            _: unknown,
            { id }: { id: string },
            context: GraphQLContext
        ) {
            const subscription = await prisma.subscription.findFirst({
                where: {
                    id,
                    mobileUserId: context.user!.id,
                },
            });

            if (!subscription) {
                throw new GraphQLError("Subscription not found", {
                    extensions: { code: "NOT_FOUND" },
                });
            }

            if ((subscription as any).status !== "ACTIVE") {
                throw new GraphQLError("Only active subscriptions can be paused", {
                    extensions: { code: "BAD_USER_INPUT" },
                });
            }

            return prisma.subscription.update({
                where: { id },
                data: { status: "PAUSED" as any },
            });
        },

        // Resume a paused subscription
        async resumeSubscription(
            _: unknown,
            { id }: { id: string },
            context: GraphQLContext
        ) {
            const subscription = await prisma.subscription.findFirst({
                where: {
                    id,
                    mobileUserId: context.user!.id,
                },
            });

            if (!subscription) {
                throw new GraphQLError("Subscription not found", {
                    extensions: { code: "NOT_FOUND" },
                });
            }

            if ((subscription as any).status !== "PAUSED") {
                throw new GraphQLError("Only paused subscriptions can be resumed", {
                    extensions: { code: "BAD_USER_INPUT" },
                });
            }

            // Calculate next execution date from now
            const nextExecutionDate = new Date();

            return prisma.subscription.update({
                where: { id },
                data: {
                    status: "ACTIVE" as any,
                    nextExecutionDate,
                    failureCount: 0,
                },
            });
        },

        // Cancel a subscription
        async cancelSubscription(
            _: unknown,
            { id }: { id: string },
            context: GraphQLContext
        ) {
            const subscription = await prisma.subscription.findFirst({
                where: {
                    id,
                    mobileUserId: context.user!.id,
                },
            });

            if (!subscription) {
                throw new GraphQLError("Subscription not found", {
                    extensions: { code: "NOT_FOUND" },
                });
            }

            if ((subscription as any).status === "CANCELLED") {
                throw new GraphQLError("Subscription is already cancelled", {
                    extensions: { code: "BAD_USER_INPUT" },
                });
            }

            return prisma.subscription.update({
                where: { id },
                data: { status: "CANCELLED" as any },
            });
        },

        // Update a subscription
        async updateSubscription(
            _: unknown,
            { id, input }: { id: string; input: { name?: string; amount?: string; endDate?: Date } },
            context: GraphQLContext
        ) {
            const subscription = await prisma.subscription.findFirst({
                where: {
                    id,
                    mobileUserId: context.user!.id,
                },
            });

            if (!subscription) {
                throw new GraphQLError("Subscription not found", {
                    extensions: { code: "NOT_FOUND" },
                });
            }

            return prisma.subscription.update({
                where: { id },
                data: {
                    ...(input.name ? { name: input.name } : {}),
                    ...(input.amount ? { amount: parseFloat(input.amount) } : {}),
                    ...(input.endDate !== undefined ? { endDate: input.endDate ? new Date(input.endDate) : null } : {}),
                },
            });
        },
    },

    // Field resolvers
    RecurringSubscription: {
        async billerName(parent: any) {
            if (!parent.billerType) return null;
            const billerRecord = await BillerCacheService.getBySlug(parent.billerType);
            return billerRecord?.name || parent.billerType;
        },
        mobileUser(parent: any) {
            return prisma.mobileUser.findUnique({
                where: { id: parent.mobileUserId },
                include: { profile: true },
            });
        },
        executions(parent: any) {
            return prisma.subscriptionExecution.findMany({
                where: { subscriptionId: parent.id },
                orderBy: { executedAt: "desc" },
                take: 10,
            });
        },
    },
};
