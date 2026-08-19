import cron, { ScheduledTask } from "node-cron";
import { prisma } from "@/lib/db/prisma";
import { logsPubSub } from "@/lib/redis/logs-pubsub";
import {
    ScheduledPaymentStatus,
    TransactionType,
    TransferType,
    NotificationType,
    NotificationPriority,
} from "@prisma/client";
import { workflowExecutor } from "@/lib/services/workflow/workflow-executor";
import { PushNotificationService } from "@/lib/services/push-notification";

/**
 * Scheduled Payment Processor
 * 
 * Background service that executes scheduled payments when they are due.
 * Runs every minute to check for payments where scheduledFor <= now.
 */
class ScheduledPaymentProcessor {
    private cronJob: ScheduledTask | null = null;
    private isProcessing = false;

    /**
     * Start the processor
     */
    start(): void {
        if (this.cronJob) {
            console.log("⚠️ Scheduled payment processor already running");
            return;
        }

        console.log("🚀 Starting scheduled payment processor...");

        // Run every minute
        this.cronJob = cron.schedule("* * * * *", async () => {
            await this.processScheduledPayments();
        });

        console.log("✅ Scheduled payment processor started");
        void logsPubSub.publishLog({
            service: "scheduled-payments",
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
            console.log("✅ Scheduled payment processor stopped");
        }
    }

    /**
     * Process all due scheduled payments
     */
    private async processScheduledPayments(): Promise<void> {
        if (this.isProcessing) return;
        this.isProcessing = true;

        try {
            const now = new Date();

            // Find all PENDING payments that are due
            const duePayments = await prisma.scheduledPayment.findMany({
                where: {
                    status: ScheduledPaymentStatus.PENDING,
                    scheduledFor: { lte: now },
                },
                include: {
                    mobileUser: {
                        include: {
                            accounts: true,
                        },
                    },
                },
                take: 10, // Process in batches to avoid overwhelming the system
            });

            if (duePayments.length === 0) {
                return;
            }

            console.log(`📋 Processing ${duePayments.length} scheduled payments`);

            for (const payment of duePayments) {
                await this.executePayment(payment);
            }

        } catch (error) {
            console.error("❌ Error processing scheduled payments:", error);
            void logsPubSub.publishLog({
                service: "scheduled-payments",
                level: "error",
                message: `Processing error: ${error instanceof Error ? error.message : "Unknown error"}`,
                timestamp: Date.now(),
            });
        } finally {
            this.isProcessing = false;
        }
    }

    /**
     * Execute a single scheduled payment
     */
    private async executePayment(payment: any): Promise<void> {
        const paymentId = payment.id;

        try {
            // Mark as processing
            await prisma.scheduledPayment.update({
                where: { id: paymentId },
                data: { status: ScheduledPaymentStatus.PROCESSING },
            });

            console.log(`⏳ Executing scheduled payment ${paymentId}: ${payment.name}`);

            let result: { success: boolean; transactionId?: string; error?: string };

            if (payment.paymentType === TransactionType.TRANSFER) {
                result = await this.executeTransfer(payment);
            } else {
                result = await this.executeBillPayment(payment);
            }

            if (result.success) {
                // Mark as completed
                await prisma.scheduledPayment.update({
                    where: { id: paymentId },
                    data: {
                        status: ScheduledPaymentStatus.COMPLETED,
                        executedAt: new Date(),
                        transactionId: result.transactionId,
                    },
                });

                console.log(`✅ Scheduled payment ${paymentId} completed`);

                // Send success notification
                await this.sendNotification(payment.mobileUserId, {
                    title: "Scheduled Payment Completed",
                    body: `Your scheduled payment "${payment.name}" for ${payment.currency} ${payment.amount} has been processed successfully.`,
                    type: "success",
                    accountNumber: payment.fromAccountNumber,
                    transactionId: result.transactionId,
                    amount: payment.amount,
                    currency: payment.currency,
                });

            } else {
                // Mark as failed
                await prisma.scheduledPayment.update({
                    where: { id: paymentId },
                    data: {
                        status: ScheduledPaymentStatus.FAILED,
                        errorMessage: result.error,
                    },
                });

                console.log(`❌ Scheduled payment ${paymentId} failed: ${result.error}`);

                // Send failure notification
                await this.sendNotification(payment.mobileUserId, {
                    title: "Scheduled Payment Failed",
                    body: `Your scheduled payment "${payment.name}" could not be processed. ${result.error}`,
                    type: "error",
                    accountNumber: payment.fromAccountNumber,
                    transactionId: result.transactionId,
                    amount: payment.amount,
                    currency: payment.currency,
                });
            }

            void logsPubSub.publishLog({
                service: "scheduled-payments",
                level: result.success ? "info" : "error",
                message: `Payment ${paymentId} ${result.success ? "completed" : "failed"}: ${payment.name}`,
                timestamp: Date.now(),
                meta: { paymentId, transactionId: result.transactionId },
            });

        } catch (error) {
            console.error(`❌ Error executing payment ${paymentId}:`, error);

            await prisma.scheduledPayment.update({
                where: { id: paymentId },
                data: {
                    status: ScheduledPaymentStatus.FAILED,
                    errorMessage: error instanceof Error ? error.message : "Unknown error",
                },
            });
        }
    }

    /**
     * Execute a transfer payment via WorkflowExecutor
     */
    private async executeTransfer(payment: any): Promise<{ success: boolean; transactionId?: string; error?: string }> {
        try {
            const result = await workflowExecutor.executeScheduledTransfer(payment, payment.mobileUser);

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
    private async executeBillPayment(payment: any): Promise<{ success: boolean; transactionId?: string; error?: string }> {
        try {
            const result = await workflowExecutor.executeScheduledBillPayment(payment, payment.mobileUser);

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
export const scheduledPaymentProcessor = new ScheduledPaymentProcessor();
