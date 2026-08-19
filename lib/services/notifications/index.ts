/**
 * NotificationService — single entry point for all user-facing message delivery.
 *
 * Channel selection rules:
 *   Critical messages (OTP, temp password): bypass smsNotifications /
 *     emailNotifications / pushNotifications preferences. OTP is never sent
 *     via push (not a secure delivery channel).
 *
 *   Standard messages (welcome, transaction alerts, account alerts): fire all
 *     channels the user has enabled simultaneously — smsNotifications,
 *     emailNotifications, pushNotifications.
 *
 * System-level provider selection (twilio/esb, resend/smtp, Firebase) is
 * handled internally by each underlying service.
 */

import { ESBSMSService } from "@/lib/services/sms";
import { emailService } from "@/lib/services/email";
import { PushNotificationService } from "@/lib/services/push-notification";
import { getNotificationChannelConfig } from "@/lib/services/notifications/channel-config";
import { NotificationType } from "@prisma/client";

export interface NotificationUser {
  id: number;
  phoneNumber?: string | null;
  username?: string | null;
  smsNotifications: boolean;
  emailNotifications: boolean;
  pushNotifications: boolean;
  profile?: {
    email?: string | null;
    firstName?: string | null;
    lastName?: string | null;
  } | null;
}

export interface DeliveryResult {
  sms: boolean;
  email: boolean;
  push: boolean;
  delivered: boolean;
  channels: string[];
}

class NotificationService {
  private displayName(user: NotificationUser): string {
    const p = user.profile;
    const full = [p?.firstName, p?.lastName].filter(Boolean).join(" ").trim();
    return full || user.username || `User ${user.id}`;
  }

  private async trySMS(phone: string, message: string, userId: number, type: string): Promise<boolean> {
    try {
      const result = await ESBSMSService.sendSMS(phone, message, userId, type);
      return result.success;
    } catch {
      return false;
    }
  }

  private async tryEmail(fn: () => Promise<boolean>): Promise<boolean> {
    try {
      return await fn();
    } catch {
      return false;
    }
  }

  private async tryPush(fn: () => Promise<any>): Promise<boolean> {
    try {
      const result = await fn();
      if (result == null) return false;
      if (typeof result.success === "boolean") return result.success;
      if (typeof result.successCount === "number") return result.successCount > 0;
      return false;
    } catch {
      return false;
    }
  }

  private result(sms: boolean, email: boolean, push: boolean): DeliveryResult {
    const channels: string[] = [];
    if (sms) channels.push("SMS");
    if (email) channels.push("Email");
    if (push) channels.push("Push");
    return { sms, email, push, delivered: sms || email || push, channels };
  }

  /**
   * Send OTP. Respects smsNotifications and emailNotifications — if both are
   * enabled the code is sent to both channels simultaneously. Push is never
   * used for OTP (not a secure delivery channel). Fallback rules ensure
   * auth-critical delivery:
   *   - If a preferred channel fails, the other is tried even if its pref is off.
   *   - If both prefs are off, any available channel is tried as a last resort.
   * Throws only when no channel is available or all channels fail.
   */
  async sendOTP(user: NotificationUser, code: string): Promise<DeliveryResult> {
    const phone = user.phoneNumber;
    const email = user.profile?.email;
    const name = this.displayName(user);
    const message = `Your verification code is: ${code}. Valid for 5 minutes. Do not share this code.`;

    if (!phone && !email) {
      throw new Error("User has no phone number or email address for OTP delivery");
    }

    const wantsSMS = !!(phone && user.smsNotifications);
    const wantsEmail = !!(email && user.emailNotifications);

    let smsOk = false;
    let emailOk = false;

    // Send to all preferred channels simultaneously
    [smsOk, emailOk] = await Promise.all([
      wantsSMS ? this.trySMS(phone!, message, user.id, "otp") : Promise.resolve(false),
      wantsEmail ? this.tryEmail(() => emailService.sendOTP(email!, code, name)) : Promise.resolve(false),
    ]);

    // SMS preferred but failed → fall back to email (critical auth)
    if (wantsSMS && !smsOk && email && !emailOk) {
      emailOk = await this.tryEmail(() => emailService.sendOTP(email, code, name));
    }

    // Both prefs off → last resort, try any available channel
    if (!smsOk && !emailOk) {
      if (phone) smsOk = await this.trySMS(phone, message, user.id, "otp");
      if (!smsOk && email) emailOk = await this.tryEmail(() => emailService.sendOTP(email, code, name));
    }

    if (!smsOk && !emailOk) {
      throw new Error("Failed to deliver OTP via SMS or email");
    }

    return this.result(smsOk, emailOk, false);
  }

  /**
   * Send a temporary password. Critical — bypasses notification preferences.
   * SMS and email are attempted; push is not used (contains sensitive credentials).
   */
  async sendTempPassword(user: NotificationUser, password: string): Promise<DeliveryResult> {
    const phone = user.phoneNumber;
    const email = user.profile?.email;
    const name = user.username ?? this.displayName(user);

    const [smsOk, emailOk] = await Promise.all([
      phone
        ? this.trySMS(phone, `Your temporary password is: ${password}. Please log in and change it immediately.`, user.id, "password_reset")
        : Promise.resolve(false),
      email
        ? this.tryEmail(() => emailService.sendTemporaryPassword(email, password, name))
        : Promise.resolve(false),
    ]);

    return this.result(smsOk, emailOk, false);
  }

  /**
   * Send welcome message with optional login credentials.
   * Standard — respects smsNotifications, emailNotifications, pushNotifications.
   */
  async sendWelcome(
    user: NotificationUser,
    credentials?: { username: string; password: string }
  ): Promise<DeliveryResult> {
    const phone = user.phoneNumber;
    const email = user.profile?.email;
    const firstName = user.profile?.firstName ?? user.username ?? "User";

    const config = await getNotificationChannelConfig(NotificationType.SYSTEM_ANNOUNCEMENT);
    const [smsOk, emailOk, pushOk] = await Promise.all([
      phone && user.smsNotifications && config.smsEnabled
        ? this.trySMS(
            phone,
            credentials
              ? `Welcome to FDH Mobile Banking! Your username is: ${credentials.username} and your temporary password is: ${credentials.password}. Please log in and change your password.`
              : `Welcome to FDH! Your account has been successfully created.`,
            user.id,
            "welcome"
          )
        : Promise.resolve(false),
      email && user.emailNotifications && config.emailEnabled
        ? credentials
          ? this.tryEmail(() => emailService.sendWelcomeWithCredentials(email, firstName, credentials.username, credentials.password))
          : this.tryEmail(() => emailService.sendEmail({
              to: email,
              subject: "Welcome to FDH",
              text: `Hello ${firstName},\n\nYour account has been created successfully.\n\nThank you for choosing our service.`,
            }))
        : Promise.resolve(false),
      user.pushNotifications && config.pushEnabled
        ? this.tryPush(() =>
            PushNotificationService.send({
              userId: user.id,
              type: "SYSTEM_ANNOUNCEMENT",
              priority: "NORMAL",
              title: "Welcome to FDH Mobile Banking",
              body: `Hello ${firstName}, your account has been created successfully.`,
              actionUrl: "/",
            })
          )
        : Promise.resolve(false),
    ]);

    return this.result(smsOk, emailOk, pushOk);
  }

  /**
   * Send transaction notification. Standard — respects user preferences.
   * All three channels fire in parallel if enabled.
   */
  async sendTransactionNotification(
    user: NotificationUser,
    details: {
      amount: string;
      currency: string;
      type: string;
      reference: string;
      timestamp: string;
    },
    accountNumber?: string
  ): Promise<DeliveryResult> {
    const phone = user.phoneNumber;
    const email = user.profile?.email;
    const name = user.username ?? this.displayName(user);
    const action = details.type === "DEBIT" ? "debited from" : "credited to";
    const isComplete = details.type !== "FAILED";

    const config = await getNotificationChannelConfig(
      isComplete ? NotificationType.TRANSACTION_COMPLETE : NotificationType.TRANSACTION_FAILED
    );

    const [smsOk, emailOk, pushOk] = await Promise.all([
      phone && user.smsNotifications && config.smsEnabled
        ? this.trySMS(
            phone,
            `Transaction: ${details.amount} ${details.currency} ${action} your account. Ref: ${details.reference}`,
            user.id,
            "transaction"
          )
        : Promise.resolve(false),
      email && user.emailNotifications && config.emailEnabled
        ? this.tryEmail(() => emailService.sendTransactionNotification(email, name, details))
        : Promise.resolve(false),
      user.pushNotifications && config.pushEnabled
        ? this.tryPush(() =>
            PushNotificationService.send({
              userId: user.id,
              type: isComplete ? "TRANSACTION_COMPLETE" : "TRANSACTION_FAILED",
              priority: "NORMAL",
              title: isComplete ? "Transaction Successful" : "Transaction Failed",
              body: `${details.amount} ${details.currency} ${action} your account`,
              actionUrl: accountNumber ? `/mobile-banking/accounts/${accountNumber}/transactions` : "/mobile-banking",
              actionData: { reference: details.reference, amount: details.amount, currency: details.currency },
            })
          )
        : Promise.resolve(false),
    ]);

    return this.result(smsOk, emailOk, pushOk);
  }

  /**
   * Send account alert (low balance, large transaction, etc.).
   * Standard — respects user preferences. All three channels fire in parallel.
   */
  async sendAccountAlert(
    user: NotificationUser,
    alertType: string,
    alertData: Record<string, unknown>,
    accountNumber?: string
  ): Promise<DeliveryResult> {
    const phone = user.phoneNumber;
    const email = user.profile?.email;
    const name = user.username ?? this.displayName(user);

    const config = await getNotificationChannelConfig(
      alertType === "SUSPICIOUS_ACTIVITY" ? NotificationType.SECURITY_ALERT : NotificationType.ACCOUNT_ALERT
    );

    const [smsOk, emailOk, pushOk] = await Promise.all([
      phone && user.smsNotifications && config.smsEnabled
        ? this.trySMS(phone, ESBSMSService.buildAlertMessage(alertType, alertData), user.id, "alert")
        : Promise.resolve(false),
      email && user.emailNotifications && config.emailEnabled
        ? this.tryEmail(() =>
            emailService.sendTransactionNotification(email, name, {
              type: alertType,
              amount: String(alertData.amount ?? "N/A"),
              currency: String(alertData.currency ?? ""),
              reference: String(alertData.transactionId ?? alertData.logId ?? "N/A"),
              timestamp: String(alertData.timestamp ?? new Date().toISOString()),
            })
          )
        : Promise.resolve(false),
      user.pushNotifications
        ? this.tryPush(() =>
            PushNotificationService.sendAccountAlert(
              user.id,
              alertType,
              accountNumber ?? String(alertData.accountNumber ?? ""),
              alertData
            )
          )
        : Promise.resolve(false),
    ]);

    return this.result(smsOk, emailOk, pushOk);
  }
}

export const notificationService = new NotificationService();
