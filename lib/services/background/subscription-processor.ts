import cron, { ScheduledTask } from "node-cron";
import { prisma } from "@/lib/db/prisma";
import { logsPubSub } from "@/lib/redis/logs-pubsub";
import {
    SubscriptionStatus,
    RecurrenceFrequency,
    TransactionType,
    NotificationType,
    NotificationPriority,
} from "@prisma/client";
import { workflowExecutor } from "@/lib/services/workflow/workflow-executor";
import { PushNotificationService } from "@/lib/services/push-notification";

/**
 * Subscription Processor
 * 
 * Background service that executes recurring subscriptions when they are due.
 * Runs every minute to check for subscriptions where nextExecutionDate <= now.
 * 
 * Key behaviors:
 * - Executes payments via workflow executor
 * - Calculates next execution date based on frequency
 * - Notifies users on both success and failure
 * - Does NOT retry failures - waits until next scheduled time
 * - Auto-pauses after maxFailures consecutive failures
 */
class SubscriptionProcessor {
    private cronJob: ScheduledTask | null = null;
    private isProcessing = false;

    /**
     * Start the processor
     */
    start(): void {
        if (this.cronJob) {
            console.log("⚠️ Subscription processor already running");
            return;
        }

        console.log("🚀 Starting subscription processor...");

        // Run every minute
        this.cronJob = cron.schedule("* * * * *", async () => {
            await this.processSubscriptions();
        });

        console.log("✅ Subscription processor started");
        void logsPubSub.publishLog({
            service: "subscriptions",
            level: "info",
            message: "Processor started",
            timestamp: Date.now(),
        });
    }

    /**
     * Stop the processor
     */
    stop(): void {
        if (this.cronJob) {
            this.cronJob.stop();
            this.cronJob = null;
            console.log("✅ Subscription processor stopped");
        }
    }

    /**
     * Process all due subscriptions
     */
    private async processSubscriptions(): Promise<void> {
        if (this.isProcessing) return;
        this.isProcessing = true;

        try {
            const now = new Date();

            // Find all ACTIVE subscriptions that are due
            const dueSubscriptions = await prisma.subscription.findMany({
                where: {
                    status: SubscriptionStatus.ACTIVE,
                    nextExecutionDate: { lte: now },
                },
                include: {
                    mobileUser: {
                        include: {
                            accounts: true,
                        },
                    },
                },
                take: 10, // Process in batches
            });

            if (dueSubscriptions.length === 0) {
                return;
            }

            console.log(`📋 Processing ${dueSubscriptions.length} subscriptions`);

            for (const subscription of dueSubscriptions) {
                await this.executeSubscription(subscription);
            }

        } catch (error) {
            console.error("❌ Error processing subscriptions:", error);
            void logsPubSub.publishLog({
                service: "subscriptions",
                level: "error",
                message: `Processing error: ${error instanceof Error ? error.message : "Unknown error"}`,
                timestamp: Date.now(),
            });
        } finally {
            this.isProcessing = false;
        }
    }

    /**
     * Execute a single subscription payment
     */
    private async executeSubscription(subscription: any): Promise<void> {
        const subscriptionId = subscription.id;

        try {
            console.log(`⏳ Executing subscription ${subscriptionId}: ${subscription.name}`);

            let result: { success: boolean; transactionId?: string; error?: string };

            if (subscription.paymentType === TransactionType.TRANSFER) {
                result = await this.executeTransfer(subscription);
            } else {
                result = await this.executeBillPayment(subscription);
            }

            // Calculate next execution date
            const nextExecutionDate = this.calculateNextExecutionDate(
                new Date(),
                subscription.frequency
            );

            // Check if subscription has expired (past end date)
            const hasExpired = subscription.endDate && nextExecutionDate > subscription.endDate;

            if (result.success) {
                // Record successful execution
                await prisma.subscriptionExecution.create({
                    data: {
                        subscriptionId,
                        success: true,
                        transactionId: result.transactionId,
                        amount: subscription.amount,
                    },
                });

                // Update subscription
                await prisma.subscription.update({
                    where: { id: subscriptionId },
                    data: {
                        lastExecutedAt: new Date(),
                        nextExecutionDate: hasExpired ? subscription.nextExecutionDate : nextExecutionDate,
                        executionCount: { increment: 1 },
                        failureCount: 0, // Reset failure count on success
                        status: hasExpired ? SubscriptionStatus.EXPIRED : SubscriptionStatus.ACTIVE,
                    },
                });

                console.log(`✅ Subscription ${subscriptionId} executed successfully`);

                // Send success notification
                await this.sendNotification(subscription.mobileUserId, {
                    title: "Subscription Payment Completed",
                    body: `Your recurring payment "${subscription.name}" for ${subscription.currency} ${subscription.amount} has been processed successfully.`,
                    type: "success",
                    accountNumber: subscription.fromAccountNumber,
                    transactionId: result.transactionId,
                    amount: subscription.amount,
                    currency: subscription.currency,
                });

            } else {
                // Record failed execution
                await prisma.subscriptionExecution.create({
                    data: {
                        subscriptionId,
                        success: false,
                        errorMessage: result.error,
                        amount: subscription.amount,
                    },
                });

                const newFailureCount = subscription.failureCount + 1;
                const shouldAutoPause = newFailureCount >= subscription.maxFailures;

                // Update subscription (do NOT retry - just track failure and move to next date)
                await prisma.subscription.update({
                    where: { id: subscriptionId },
                    data: {
                        lastExecutedAt: new Date(),
                        nextExecutionDate: hasExpired ? subscription.nextExecutionDate : nextExecutionDate,
                        failureCount: newFailureCount,
                        status: shouldAutoPause
                            ? SubscriptionStatus.PAUSED
                            : (hasExpired ? SubscriptionStatus.EXPIRED : SubscriptionStatus.ACTIVE),
                    },
                });

                console.log(`❌ Subscription ${subscriptionId} failed: ${result.error}`);

                // Send failure notification
                const notificationBody = shouldAutoPause
                    ? `Your recurring payment "${subscription.name}" has been paused after ${subscription.maxFailures} consecutive failures. Last error: ${result.error}`
                    : `Your recurring payment "${subscription.name}" failed. ${result.error}. The next attempt will be made on the next scheduled date.`;

                await this.sendNotification(subscription.mobileUserId, {
                    title: shouldAutoPause ? "Subscription Paused" : "Subscription Payment Failed",
                    body: notificationBody,
                    type: "error",
                    accountNumber: subscription.fromAccountNumber,
                    transactionId: result.transactionId,
                    amount: subscription.amount,
                    currency: subscription.currency,
                });
            }

            void logsPubSub.publishLog({
                service: "subscriptions",
                level: result.success ? "info" : "error",
                message: `Subscription ${subscriptionId} ${result.success ? "completed" : "failed"}: ${subscription.name}`,
                timestamp: Date.now(),
                meta: { subscriptionId, transactionId: result.transactionId },
            });

        } catch (error) {
            console.error(`❌ Error executing subscription ${subscriptionId}:`, error);

            // Record execution failure
            await prisma.subscriptionExecution.create({
                data: {
                    subscriptionId,
                    success: false,
                    errorMessage: error instanceof Error ? error.message : "Unknown error",
                    amount: subscription.amount,
                },
            });

            // Update failure count
            await prisma.subscription.update({
                where: { id: subscriptionId },
                data: {
                    failureCount: { increment: 1 },
                    nextExecutionDate: this.calculateNextExecutionDate(
                        new Date(),
                        subscription.frequency
                    ),
                },
            });
        }
    }

    /**
     * Execute a transfer payment via WorkflowExecutor
     */
    private async executeTransfer(subscription: any): Promise<{ success: boolean; transactionId?: string; error?: string }> {
        try {
            // Create a payment object compatible with scheduled payment processor
            const paymentData = {
                ...subscription,
                scheduledFor: new Date(),
            };

            const result = await workflowExecutor.executeScheduledTransfer(paymentData, subscription.mobileUser);

            if (result.success) {
                const txRef = result.output?.transaction?.reference ||
                    result.output?.transaction?.t24Reference ||
                    result.output?.reference ||
                    result.output?.id;

                return {
                    success: true,
                    transactionId: txRef,
                };
            } else {
                return {
                    success: false,
                    error: result.error || result.structuredError?.message || "Transfer failed",
                };
            }
        } catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : "Transfer execution error",
            };
        }
    }

    /**
     * Execute a bill payment via WorkflowExecutor
     */
    private async executeBillPayment(subscription: any): Promise<{ success: boolean; transactionId?: string; error?: string }> {
        try {
            const paymentData = {
                ...subscription,
                scheduledFor: new Date(),
            };

            const result = await workflowExecutor.executeScheduledBillPayment(paymentData, subscription.mobileUser);

            if (result.success) {
                const txRef = result.output?.transaction?.reference ||
                    result.output?.transaction?.t24Reference ||
                    result.output?.reference ||
                    result.output?.id;

                return {
                    success: true,
                    transactionId: txRef,
                };
            } else {
                return {
                    success: false,
                    error: result.error || result.structuredError?.message || "Bill payment failed",
                };
            }
        } catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : "Bill payment execution error",
            };
        }
    }

    /**
     * Calculate the next execution date based on frequency
     */
    private calculateNextExecutionDate(currentDate: Date, frequency: RecurrenceFrequency): Date {
        const next = new Date(currentDate);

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
                next.setMonth(next.getMonth() + 1); // Default to monthly
        }

        return next;
    }

    /**
     * Send push notification to user
     */
    private async sendNotification(
        userId: number,
        notification: { title: string; body: string; type: string; accountNumber?: string; transactionId?: string; amount?: string; currency?: string }
    ): Promise<void> {
        try {
            const isSuccess = notification.type === "success";
            const type = isSuccess ? NotificationType.TRANSACTION_COMPLETE : NotificationType.TRANSACTION_FAILED;
            const actionUrl = notification.accountNumber
                ? `/mobile-banking/accounts/${notification.accountNumber}/transactions`
                : undefined;
            const actionData = notification.accountNumber
                ? {
                    transactionId: notification.transactionId,
                    amount: notification.amount,
                    currency: notification.currency,
                    type: isSuccess ? "COMPLETE" : "FAILED",
                }
                : undefined;

            await PushNotificationService.send({
                userId,
                title: notification.title,
                body: notification.body,
                type,
                priority: NotificationPriority.HIGH,
                actionUrl,
                actionData,
            });
        } catch (error) {
            console.error("Failed to send notification:", error);
        }
    }
}

// Singleton instance
export const subscriptionProcessor = new SubscriptionProcessor();
