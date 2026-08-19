import { AuditStatus, AuditUserType } from '@/types/enums';
import { messaging } from '@/lib/firebase/admin';
import { prisma } from '@/lib/db/prisma';
import crypto from 'crypto';
import { notificationEvents } from '@/lib/events/notification-events';
import { getNotificationChannelConfig } from '@/lib/services/notifications/channel-config';
import { NotificationType } from '@prisma/client';

export interface SendPushNotificationParams {
  userId: number;
  type: string;
  priority?: string;
  title: string;
  body: string;
  imageUrl?: string;
  actionUrl?: string;
  actionData?: any;
  deviceId?: string; // Send to specific device, or all if null
  primaryOnly?: boolean;        // Send exclusively to the primary device
  noFallback?: boolean;         // Suppress any-device fallback when primaryOnly=true and no primary found
  skipPersistence?: boolean; // If true, do not record in database
}

export class PushNotificationService {
  /**
   * Resolve the correct Android notification channel for a given type/priority.
   */
  private static _resolveChannelId(type: string, priority?: string): string {
    if (type === 'NEW_DEVICE_ATTEMPT') return 'device_approval_channel';
    if (
      ['ACCOUNT_FROZEN', 'LOGIN_ALERT', 'SECURITY_ALERT', 'PAYMENT_DUE', 'TRANSACTION_FAILED'].includes(type) ||
      priority === 'URGENT' ||
      priority === 'HIGH'
    ) {
      return 'fdh_high_priority';
    }
    return 'fdh_default';
  }

  /**
   * Build a GraphQL-compatible notification payload for subscriptions.
   */
  private static _buildNotificationPayload(record: {
    id: string;
    type: string;
    priority: string;
    title: string;
    body: string;
    imageUrl?: string | null;
    actionUrl?: string | null;
    actionData?: any;
    status: string;
    sentAt?: Date | null;
    deliveredAt?: Date | null;
    readAt?: Date | null;
    createdAt?: Date;
  }) {
    return {
      ...record,
      imageUrl: record.imageUrl ?? null,
      actionUrl: record.actionUrl ?? null,
      actionData: record.actionData ?? null,
      sentAt: record.sentAt?.toISOString() ?? null,
      deliveredAt: record.deliveredAt?.toISOString() ?? null,
      readAt: record.readAt?.toISOString() ?? null,
      createdAt: record.createdAt?.toISOString() ?? new Date().toISOString(),
    };
  }

  /**
   * Send push notification to user's device(s)
   */
  static async send(params: SendPushNotificationParams) {
    const {
      userId,
      type,
      priority = 'NORMAL',
      title,
      body,
      imageUrl,
      actionUrl,
      actionData,
      deviceId,
      primaryOnly,
      noFallback,
      skipPersistence = false,
    } = params;

    try {
      // Check if Firebase messaging is available
      if (!messaging) {
        throw new Error('Firebase messaging not initialized');
      }

      // Check global user push preference and blocked status
      const user = await prisma.mobileUser.findUnique({
        where: { id: userId },
        select: { pushNotifications: true, isBlocked: true, isActive: true }
      });

      if (user && (user.isBlocked || !user.isActive)) {
        console.log(`User ${userId} is blocked or inactive, skipping push notification`);
        return null;
      }

      if (user && !user.pushNotifications) {
        console.log(`Push notifications are globally disabled for user ${userId}`);
        return null;
      }

      // Get user devices with FCM tokens and push enabled
      let devices = await prisma.mobileDevice.findMany({
        where: {
          mobileUserId: userId,
          isActive: true,
          pushEnabled: true,
          fcmToken: { not: null },
          ...(deviceId && { deviceId }),
          ...(primaryOnly && { isPrimary: true }),
        },
      });

      // Fallback: If primaryOnly was requested but no primary device found,
      // try sending to any active device for this user (unless noFallback is set)
      if (primaryOnly && devices.length === 0) {
        if (!noFallback) {
          console.log(`No primary device found for user ${userId}, falling back to any active device`);
          devices = await prisma.mobileDevice.findMany({
            where: {
              mobileUserId: userId,
              isActive: true,
              pushEnabled: true,
              fcmToken: { not: null },
              ...(deviceId && { deviceId }),
            },
          });
        } else {
          console.log(`[push] No primary device for user ${userId} — notification dropped (noFallback=true)`);
          return null;
        }
      }

      if (devices.length === 0) {
        console.log(`No active devices with push enabled found for user ${userId}`);
        return null;
      }

      const tokens = devices.map((d: any) => d.fcmToken!).filter(Boolean);

      if (tokens.length === 0) {
        throw new Error(`No valid FCM tokens found for user ${userId}`);
      }

      // Create notification ID
      const notificationId = crypto.randomUUID();

      // Create notification record in database (unless skipped)
      let createdNotification: any = null;
      if (!skipPersistence) {
        createdNotification = await prisma.pushNotification.create({
          data: {
            id: notificationId,
            mobileUserId: userId,
            deviceId: deviceId || null,
            type: type as any,
            priority: priority as any,
            title,
            body,
            imageUrl,
            actionUrl,
            actionData,
            status: AuditStatus.PENDING,
          },
        });
      }

      // Check admin channel config before sending via FCM
      const channelConfig = await getNotificationChannelConfig(type as NotificationType);
      if (!channelConfig.pushEnabled) {
        console.log(`Push admin-disabled for type ${type}; persisting inbox record only`);
        if (!skipPersistence) {
          await prisma.pushNotification.update({
            where: { id: notificationId },
            data: { status: 'SENT', sentAt: new Date() },
          });
        }

        const emittedNotification = this._buildNotificationPayload({
          id: notificationId,
          type,
          priority,
          title,
          body,
          imageUrl,
          actionUrl,
          actionData,
          status: 'SENT',
          sentAt: new Date(),
          deliveredAt: null,
          readAt: null,
          createdAt: createdNotification?.createdAt ?? new Date(),
        });

        await notificationEvents.publish(userId, emittedNotification);
        return { success: true, successCount: 0, failureCount: 0, notificationId };
      }

      // Prepare message
      // For NEW_DEVICE_ATTEMPT we use data-only on Android (so our background
      // handler can create a local notification with action buttons) and an
      // APNS alert on iOS (so the OS displays it with the DEVICE_APPROVAL
      // category actions). For all other types we keep the standard
      // top-level notification.
      const isDeviceApproval = type === 'NEW_DEVICE_ATTEMPT';

      const androidPriority = priority === 'HIGH' || priority === 'URGENT' ? 'high' : 'normal';
      const androidNotificationPriority = priority === 'HIGH' || priority === 'URGENT' ? 'high' : 'default';

      // Pass subtype/category as top-level data keys so the mobile UI can
      // choose the right icon/label without parsing actionData first.
      const notificationSubType = actionData?.subType || actionData?.alertType || null;
      const notificationCategory = actionData?.category || null;

      const message: any = {
        ...(isDeviceApproval
          ? {
              // Data-only for Android; title/body passed in data so the app
              // can build the local notification in the background handler.
              data: {
                notificationId,
                type,
                priority,
                title,
                body,
                ...(notificationSubType && { subType: notificationSubType }),
                ...(notificationCategory && { category: notificationCategory }),
                ...(actionUrl && { actionUrl }),
                ...(actionData && { actionData: JSON.stringify(actionData) }),
              },
            }
          : {
              notification: {
                title,
                body,
                ...(imageUrl && { image: imageUrl }),
              },
              data: {
                notificationId,
                type,
                priority,
                ...(notificationSubType && { subType: notificationSubType }),
                ...(notificationCategory && { category: notificationCategory }),
                ...(actionUrl && { actionUrl }),
                ...(actionData && { actionData: JSON.stringify(actionData) }),
              },
            }),
        // Android-specific configuration
        android: {
          priority: androidPriority,
          ...(isDeviceApproval
            ? {}
            : {
                notification: {
                  channelId: this._resolveChannelId(type, priority),
                  priority: androidNotificationPriority,
                  defaultSound: true,
                  defaultVibrateTimings: true,
                },
              }),
        },
        // iOS-specific configuration
        apns: {
          payload: {
            aps: {
              sound: 'default',
              badge: 1,
              ...(isDeviceApproval && {
                category: 'DEVICE_APPROVAL',
                alert: { title, body },
              }),
            },
          },
        },
        tokens,
      };

      console.log(`Sending push notification to ${tokens.length} device(s) for user ${userId}`);

      // Send via Firebase
      const response = await messaging.sendEachForMulticast(message);

      console.log(`Push notification sent: ${response.successCount} success, ${response.failureCount} failed`);

      // Update notification status in database (unless skipped)
      if (!skipPersistence) {
        await prisma.pushNotification.update({
          where: { id: notificationId },
          data: {
            status: response.successCount > 0 ? 'SENT' : 'FAILED',
            sentAt: new Date(),
            ...(response.failureCount > 0 && {
              failureReason: response.responses.find((r) => r.error)?.error?.message,
            }),
          },
        });
      }

      // Notify active GraphQL subscriptions
      const emittedNotification = this._buildNotificationPayload({
        id: notificationId,
        type,
        priority,
        title,
        body,
        imageUrl,
        actionUrl,
        actionData,
        status: response.successCount > 0 ? 'SENT' : 'FAILED',
        sentAt: new Date(),
        deliveredAt: null,
        readAt: null,
        createdAt: createdNotification?.createdAt ?? new Date(),
      });

      await notificationEvents.publish(userId, emittedNotification);

      // Handle invalid tokens
      if (response.failureCount > 0) {
        const invalidTokens: string[] = [];

        response.responses.forEach((resp, idx) => {
          if (resp.error) {
            console.error(`Failed to send to token ${idx}:`, resp.error.message);

            // Check if token is invalid
            if (
              resp.error.code === 'messaging/invalid-registration-token' ||
              resp.error.code === 'messaging/registration-token-not-registered'
            ) {
              invalidTokens.push(tokens[idx]);
            }
          }
        });

        // Remove invalid tokens
        if (invalidTokens.length > 0) {
          await this.removeInvalidTokens(invalidTokens);
        }
      }

      return {
        success: response.successCount > 0,
        successCount: response.successCount,
        failureCount: response.failureCount,
        notificationId,
      };
    } catch (error) {
      console.error('Error sending push notification:', error);
      throw error;
    }
  }

  /**
   * Send notification about checkbook status change
   */
  static async sendCheckbookStatusUpdate(
    userId: number,
    status: string,
    requestId: string
  ) {
    const statusMessages: Record<string, { title: string; body: string }> = {
      APPROVED: {
        title: 'Checkbook Request Approved',
        body: 'Your checkbook request has been approved',
      },
      READY_FOR_COLLECTION: {
        title: 'Checkbook Ready',
        body: 'Your checkbook is ready for collection',
      },
      COLLECTED: {
        title: 'Checkbook Collected',
        body: 'Your checkbook has been marked as collected',
      },
      REJECTED: {
        title: 'Checkbook Request Rejected',
        body: 'Your checkbook request was rejected',
      },
    };

    const message = statusMessages[status] || {
      title: 'Checkbook Update',
      body: 'Your checkbook request status has changed',
    };

    return this.send({
      userId,
      type: 'CHECKBOOK_STATUS',
      priority: status === 'READY_FOR_COLLECTION' ? 'HIGH' : 'NORMAL',
      title: message.title,
      body: message.body,
      actionUrl: '/banking/cheque',
      actionData: { status, requestId, checkbookRequestId: requestId },
    });
  }

  /**
   * Send account frozen notification
   */
  static async sendAccountFrozenAlert(
    userId: number,
    accountNumber: string,
    frozen: boolean
  ) {
    return this.send({
      userId,
      type: 'ACCOUNT_FROZEN',
      priority: 'HIGH',
      title: frozen ? 'Account Frozen' : 'Account Unfrozen',
      body: frozen
        ? `Your account ${accountNumber} has been frozen`
        : `Your account ${accountNumber} has been unfrozen`,
      actionUrl: `/mobile-banking/accounts/${accountNumber}`,
      actionData: { accountNumber, frozen },
    });
  }

  /**
   * Send transaction notification
   */
  static async sendTransactionAlert(
    userId: number,
    transactionType: 'COMPLETE' | 'FAILED',
    amount: string,
    currency: string,
    transactionId: string,
    accountNumber: string
  ) {
    const isComplete = transactionType === 'COMPLETE';

    return this.send({
      userId,
      type: isComplete ? 'TRANSACTION_COMPLETE' : 'TRANSACTION_FAILED',
      priority: 'NORMAL',
      title: isComplete ? 'Transaction Successful' : 'Transaction Failed',
      body: isComplete
        ? `${amount} ${currency} transaction completed successfully`
        : `${amount} ${currency} transaction failed`,
      actionUrl: `/mobile-banking/accounts/${accountNumber}/transactions`,
      actionData: { transactionId, amount, currency, type: transactionType },
    });
  }

  /**
   * Send test notification
   */
  static async sendTestNotification(
    userId: number,
    deviceId?: string,
    category?: string,
    isMarketing?: boolean
  ) {
    const isPromotion = category === 'PROMOTION' || isMarketing === true;
    return this.send({
      userId,
      type: isPromotion ? 'PROMOTION' : 'SYSTEM_ANNOUNCEMENT',
      priority: 'NORMAL',
      title: isPromotion ? 'Test Promotion' : 'Test Notification',
      body: isPromotion
        ? 'This is a test promotional notification from your mobile banking app'
        : 'This is a test push notification from your mobile banking app',
      actionUrl: '/notifications',
      actionData: { ...(category && { category }) },
      deviceId,
    });
  }

  /**
   * Send system or marketing announcement to a user.
   * Promotional content is tagged with the PROMOTION notification type.
   */
  static async sendSystemAnnouncement(
    userId: number,
    title: string,
    body: string,
    options?: {
      actionUrl?: string;
      actionData?: any;
      category?: string;
      isMarketing?: boolean;
      imageUrl?: string;
      deviceId?: string;
    }
  ) {
    const { category, isMarketing } = options || {};
    const isPromotion = category === 'PROMOTION' || isMarketing === true;

    return this.send({
      userId,
      type: isPromotion ? 'PROMOTION' : 'SYSTEM_ANNOUNCEMENT',
      priority: isPromotion ? 'NORMAL' : 'HIGH',
      title,
      body,
      imageUrl: options?.imageUrl,
      actionUrl: options?.actionUrl ?? '/notifications',
      actionData: {
        ...(options?.actionData || {}),
        ...(category && { category }),
      },
      deviceId: options?.deviceId,
    });
  }

  /**
   * Send account alert notification
   */
  static async sendAccountAlert(
    userId: number,
    alertType: string,
    accountNumber: string,
    alertData: any
  ) {
    const alertMessages: Record<string, { title: string; body: (data: any) => string; priority: string }> = {
      LOW_BALANCE: {
        title: 'Low Balance Alert',
        body: (data) => `Your account ${accountNumber} balance is ${data.balance || 'low'}`,
        priority: 'HIGH',
      },
      LARGE_TRANSACTION: {
        title: 'Large Transaction',
        body: (data) => `Large transaction of ${data.amount} ${data.currency} detected on account ${accountNumber}`,
        priority: 'HIGH',
      },
      SUSPICIOUS_ACTIVITY: {
        title: 'Security Alert',
        body: (data) => `Suspicious activity detected on account ${accountNumber}: ${data.reason || 'Please review'}`,
        priority: 'URGENT',
      },
      PAYMENT_DUE: {
        title: 'Payment Due',
        body: (data) => `Payment of ${data.amount} ${data.currency} is due on ${data.dueDate}`,
        priority: 'NORMAL',
      },
      ACCOUNT_LOGIN: {
        title: 'New Login Detected',
        body: (data) => `New login to your account from ${data.device || 'unknown device'}`,
        priority: 'HIGH',
      },
    };

    const alert = alertMessages[alertType] || {
      title: 'Account Alert',
      body: () => 'Please check your account',
      priority: 'NORMAL',
    };

    // High-risk security alerts are surfaced as SECURITY_ALERT so the mobile
    // UI can render the appropriate shield icon and label.
    const isSecurityAlert = alertType === 'SUSPICIOUS_ACTIVITY';

    return this.send({
      userId,
      type: isSecurityAlert ? 'SECURITY_ALERT' : 'ACCOUNT_ALERT',
      priority: isSecurityAlert ? 'URGENT' : alert.priority,
      title: alert.title,
      body: alert.body(alertData),
      actionUrl: `/mobile-banking/accounts/${accountNumber}`,
      actionData: { alertType, accountNumber, subType: alertType, ...alertData },
    });
  }

  /**
   * Send login alert notification
   */
  static async sendLoginAlert(
    userId: number,
    deviceId: string,
    deviceName: string,
    location?: string,
    ipAddress?: string
  ) {
    return this.send({
      userId,
      type: 'LOGIN_ALERT',
      priority: 'HIGH',
      title: 'New Login Detected',
      body: location
        ? `New login from ${deviceName} in ${location}`
        : `New login from ${deviceName}`,
      actionUrl: '/security/devices',
      actionData: { deviceId, deviceName, location, ipAddress },
    });
  }

  /**
   * Send notification when a new device attempts to login (pending approval)
   */
  static async sendNewDeviceLoginAttempt(
    userId: number,
    deviceId: string,
    deviceName: string,
    deviceModel?: string,
    deviceOs?: string,
    location?: string,
    ipAddress?: string
  ) {
    const deviceInfo = [deviceModel, deviceOs].filter(Boolean).join(' • ');
    const locationInfo = location ? ` from ${location}` : '';

    return this.send({
      userId,
      type: 'NEW_DEVICE_ATTEMPT',
      priority: 'HIGH',
      title: 'New Device Login Attempt',
      body: `A new device (${deviceName}${deviceInfo ? ` - ${deviceInfo}` : ''}) is attempting to login${locationInfo} and requires approval`,
      actionUrl: '/security/devices',
      actionData: { deviceId, deviceName, deviceModel, deviceOs, location, ipAddress },
      primaryOnly: true,
      noFallback: true,
    });
  }

  /**
   * Send payment due reminder
   */
  static async sendPaymentDueReminder(
    userId: number,
    amount: string,
    currency: string,
    dueDate: string,
    paymentId: string
  ) {
    return this.send({
      userId,
      type: 'PAYMENT_DUE',
      priority: 'NORMAL',
      title: 'Payment Reminder',
      body: `Payment of ${amount} ${currency} is due on ${dueDate}`,
      actionUrl: `/payments/${paymentId}`,
      actionData: { amount, currency, dueDate, paymentId },
    });
  }

  /**
   * Send terms and conditions updated notification
   */
  static async sendTermsUpdatedNotification(
    userId: number,
    version: string
  ) {
    return this.send({
      userId,
      type: 'TERMS_UPDATED',
      priority: 'HIGH',
      title: 'Terms & Conditions Updated',
      body: `We have updated our Terms & Conditions (Version ${version}). Please review them.`,
      actionUrl: '/terms',
      actionData: { version },
    });
  }

  /**
   * Send privacy policy updated notification
   */
  static async sendPrivacyPolicyUpdatedNotification(
    userId: number,
    version: string
  ) {
    return this.send({
      userId,
      type: 'PRIVACY_UPDATED',
      priority: 'HIGH',
      title: 'Privacy Policy Updated',
      body: `We have updated our Privacy Policy (Version ${version}). Please review them.`,
      actionUrl: '/privacy',
      actionData: { version },
    });
  }

  /**
   * Remove invalid FCM tokens
   */
  private static async removeInvalidTokens(tokens: string[]) {
    console.log(`Removing ${tokens.length} invalid FCM token(s)`);

    await prisma.mobileDevice.updateMany({
      where: { fcmToken: { in: tokens } },
      data: { fcmToken: null },
    });
  }
}
