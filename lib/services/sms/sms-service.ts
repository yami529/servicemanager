import Twilio from 'twilio';
import { SMSResponse } from './types';
import { SMSLogger } from './sms-logger';
import { ESBClient } from '../shared/esb-client';
import { ProcessLogger } from '@/lib/utils/process-logger';
import { ESB_SMS_URL, ESB_USERNAME, ESB_PASSWORD, ESB_CLIENT_ID } from '@/lib/config/esb-config';
import { ConfigurationService } from '@/lib/services/configuration-service';

async function getTwilioClient(): Promise<{ client: Twilio.Twilio; from: string }> {
  const config = await ConfigurationService.getSmsConfig();
  const accountSid = config.account_sid || process.env.TWILIO_ACCOUNT_SID || '';
  const authToken = config.auth_token || process.env.TWILIO_AUTH_TOKEN || '';
  const from = config.from || process.env.TWILIO_FROM_NUMBER || '';
  if (!accountSid || !authToken) {
    throw new Error('Twilio credentials are not configured');
  }
  if (!from) {
    throw new Error('Twilio "from" number is not configured');
  }
  return { client: Twilio(accountSid, authToken), from };
}

export class ESBSMSService {
  private static client = new ESBClient({
    authentication: {
      type: 'basic',
      username: ESB_USERNAME,
      password: ESB_PASSWORD,
    }
  });

  private static readonly SMS_URL = ESB_SMS_URL;

  private static readonly CLIENT_ID = ESB_CLIENT_ID;

  /**
   * Send SMS via ESB Gateway
   */
  static async sendSMS(
    phoneNumber: string,
    message: string,
    userId: number = 1,
    type: string = 'generic'
  ): Promise<SMSResponse> {
    // Check user preference for non-critical SMS
    const criticalTypes = ['otp', 'password_reset'];
    if (!criticalTypes.includes(type)) {
      const { prisma } = await import('@/lib/db/prisma');
      const user = await prisma.mobileUser.findUnique({
        where: { id: userId },
        select: { smsNotifications: true }
      });

      if (user && !user.smsNotifications) {
        console.log(`SMS notifications are disabled for user ${userId}. Skipping ${type} message.`);
        return {
          success: false,
          status: 'skipped',
          error: 'User disabled SMS notifications'
        };
      }
    }
    const masked = phoneNumber ? phoneNumber.replace(/(\d{3})\d+(\d{3})/, "$1****$2") : "";

    // Initialize logger
    const logger = new ProcessLogger({ service: "sms", userId, meta: { type, phoneNumber: masked } });

    // Log SMS to database
    const smsId = await SMSLogger.log({
      userId,
      phoneNumber,
      message,
      type,
      status: 'ready',
    });

    await logger.log(`Queued SMS (${type}) to ${masked}`, "info", { smsId });

    try {
      const provider = await ConfigurationService.getSmsProvider();

      let result: { ok: boolean; data?: any; error?: string; raw?: any };

      if (provider === 'twilio') {
        try {
          const { client, from } = await getTwilioClient();
          const twilioMessage = await client.messages.create({
            body: message,
            from,
            to: phoneNumber,
          });

          result = {
            ok: true,
            data: { messageId: twilioMessage.sid, status: twilioMessage.status },
          };
        } catch (twilioError: any) {
          result = {
            ok: false,
            error: twilioError.message || 'Failed to send SMS via Twilio',
            raw: twilioError,
          };
        }
      } else {
        const payload = {
          client: this.CLIENT_ID,
          message: message,
          phoneNumber: phoneNumber,
        };

        result = await this.client.post(this.SMS_URL, payload);
      }

      if (result.ok) {
        // Update status to sent
        if (smsId > 0) {
          await SMSLogger.updateStatus(smsId, 'sent', result.data ?? {});
        }

        await logger.log(`Sent SMS (${type}) to ${masked}`, "info", { 
          smsId, 
          messageId: result.data?.messageId || result.data?.id 
        });

        return {
          success: true,
          status: 'sent',
          messageId: result.data?.messageId || result.data?.id,
          details: result.data ?? {},
          smsId,
        };
      }

      // Update status to failed
      if (smsId > 0) {
        await SMSLogger.updateStatus(smsId, 'failed', {
          error: result.error || 'Failed to send SMS',
          response: result.raw,
        });
      }

      await logger.log(`Failed to send SMS (${type}) to ${masked}: ${result.error}`, "error", { smsId });

      return {
        success: false,
        status: 'failed',
        error: result.error || 'Failed to send SMS',
        details: result.data ?? result.raw,
        smsId,
      };
    } catch (error: any) {
      console.error('ESB SMS Error:', error);

      // Update status to failed
      if (smsId > 0) {
        await SMSLogger.updateStatus(smsId, 'failed', {
          error: error.message || 'Unknown error occurred',
        });
      }

      await logger.log(`ESB SMS Error (${type}) to ${masked}: ${error.message}`, "error", { smsId });

      return {
        success: false,
        status: 'failed',
        error: error.message || 'Unknown error occurred',
        smsId,
      };
    }
  }

  /**
   * Send OTP via SMS
   */
  static async sendOTP(phoneNumber: string, otp: string, userId: number = 1): Promise<SMSResponse> {
    const message = `Your verification code is: ${otp}. Valid for 5 minutes. Do not share this code with anyone.`;
    return this.sendSMS(phoneNumber, message, userId, 'otp');
  }

  /**
   * Send account alert via SMS
   */
  static buildAlertMessage(alertType: string, alertData: any): string {
    switch (alertType) {
      case 'LOW_BALANCE':
        return `Alert: Your account balance (${alertData.balance} ${alertData.currency}) is below the threshold of ${alertData.threshold} ${alertData.currency}.`;
      case 'LARGE_TRANSACTION':
        return `Alert: A ${alertData.type} transaction of ${alertData.amount} ${alertData.currency} was ${alertData.type === 'DEBIT' ? 'debited from' : 'credited to'} your account.`;
      case 'SUSPICIOUS_ACTIVITY':
        return `Security Alert: Suspicious activity detected on your account. Reason: ${alertData.reason}. Please contact support if this wasn't you.`;
      case 'PASSWORD_CHANGE':
        return `Security Alert: Your account password was changed. If you did not make this change, please contact support immediately.`;
      default:
        return `Account Alert: ${alertType}`;
    }
  }

  static async sendAccountAlert(
    phoneNumber: string,
    alertType: string,
    alertData: any,
    userId: number = 1
  ): Promise<SMSResponse> {
    return this.sendSMS(phoneNumber, this.buildAlertMessage(alertType, alertData), userId, 'alert');
  }

  /**
   * Send transaction notification via SMS
   */
  static async sendTransactionNotification(
    phoneNumber: string,
    amount: string,
    currency: string,
    type: 'DEBIT' | 'CREDIT',
    balance?: string,
    userId: number = 1
  ): Promise<SMSResponse> {
    const action = type === 'DEBIT' ? 'debited from' : 'credited to';
    let message = `Transaction: ${amount} ${currency} ${action} your account.`;

    if (balance) {
      message += ` New balance: ${balance} ${currency}`;
    }

    return this.sendSMS(phoneNumber, message, userId, 'transaction');
  }

  /**
   * Send password reset code via SMS
   */
  static async sendPasswordReset(phoneNumber: string, resetCode: string, userId: number = 1): Promise<SMSResponse> {
    // Debug logging for specific phone number
    if (phoneNumber === '265977396223') {
      console.log('═══════════════════════════════════════════════════════');
      console.log('🔑 DEBUG PASSWORD RESET FOR 265977396223');
      console.log('═══════════════════════════════════════════════════════');
      console.log('RESET CODE:', resetCode);
      console.log('User ID:', userId);
      console.log('Timestamp:', new Date().toISOString());
      console.log('═══════════════════════════════════════════════════════');
    }
    
    const message = `Your password reset code is: ${resetCode}. This code will expire in 30 minutes. Do not share this code.`;
    return this.sendSMS(phoneNumber, message, userId, 'password_reset');
  }

  /**
   * Send welcome message
   */
  static async sendWelcome(phoneNumber: string, firstName: string, userId: number = 1): Promise<SMSResponse> {
    const message = `Welcome ${firstName}! Your account has been successfully created. Thank you for choosing our service.`;
    return this.sendSMS(phoneNumber, message, userId, 'welcome');
  }
}
