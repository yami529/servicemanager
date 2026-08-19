import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";
import { Resend } from "resend";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { prisma } from "@/lib/db/prisma";

async function getSmtpTransporter(): Promise<Transporter> {
  const host = await ConfigurationService.getSmtpHost();
  const port = await ConfigurationService.getSmtpPort();
  const secure = await ConfigurationService.getSmtpSecure();
  const user = await ConfigurationService.getSmtpUser();
  const pass = await ConfigurationService.getSmtpPassword();
  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: user ? { user, pass: pass || "" } : undefined,
  });
}

async function getResendClient(): Promise<Resend> {
  const config = await ConfigurationService.getEmailConfig();
  const apiKey = config.api_key || process.env.RESEND_API_KEY || "";
  if (!apiKey) {
    throw new Error("Resend API key is not configured");
  }
  return new Resend(apiKey);
}

export interface EmailOptions {
  to: string | string[];
  subject: string;
  text?: string;
  html?: string;
  from?: string;
  cc?: string | string[];
  bcc?: string | string[];
  attachments?: Array<{
    filename: string;
    content?: Buffer | string;
    path?: string;
    cid?: string;
  }>;
  userId?: number;
  type?: string;
}

export class EmailService {
  /**
   * Send an email
   */
  async sendEmail(options: EmailOptions): Promise<boolean> {
    // Check user preference for non-critical Email
    const { userId, type } = options;
    const criticalTypes = ['otp', 'password_reset'];

    if (userId && type && !criticalTypes.includes(type)) {
      const { prisma } = await import('@/lib/db/prisma');
      const user = await prisma.mobileUser.findUnique({
        where: { id: userId },
        select: { emailNotifications: true }
      });

      if (user && !user.emailNotifications) {
        console.log(`Email notifications are disabled for user ${userId}. Skipping ${type} message.`);
        return false;
      }
    }

    const provider = await ConfigurationService.getEmailProvider();
    const fromAddress = options.from || (await ConfigurationService.getSmtpFrom());
    const toAddresses = Array.isArray(options.to) ? options.to : [options.to];
    const ccAddresses = options.cc
      ? Array.isArray(options.cc)
        ? options.cc
        : [options.cc]
      : undefined;
    const bccAddresses = options.bcc
      ? Array.isArray(options.bcc)
        ? options.bcc
        : [options.bcc]
      : undefined;

    const emailLog = await prisma.emailLog.create({
      data: {
        to: toAddresses.join(", "),
        subject: options.subject,
        status: "ready",
        details: {
          provider,
          from: fromAddress,
          type: options.type ?? null,
          userId: options.userId ?? null,
        },
      },
    });

    try {
      if (provider === "resend") {
        const resend = await getResendClient();
        const payload: any = {
          from: fromAddress,
          to: toAddresses,
          subject: options.subject,
          text: options.text,
          html: options.html,
        };
        if (ccAddresses && ccAddresses.length > 0) payload.cc = ccAddresses;
        if (bccAddresses && bccAddresses.length > 0) payload.bcc = bccAddresses;
        if (options.attachments && options.attachments.length > 0) {
          const { readFileSync } = await import("fs");
          payload.attachments = options.attachments
            .map((att) => {
              const content = att.content ?? (att.path ? readFileSync(att.path) : undefined);
              if (!content) return null;
              return { filename: att.filename, content };
            })
            .filter(Boolean);
        }

        const result = await resend.emails.send(payload);

        if (result.error) {
          throw new Error(result.error.message || "Resend API error");
        }

        await prisma.emailLog.update({
          where: { id: emailLog.id },
          data: {
            status: "sent",
            sentAt: new Date(),
            attemptCount: 1,
            details: {
              ...((emailLog.details as object) ?? {}),
              providerResponseId: result.data?.id,
            },
          },
        });

        console.log("✅ Email sent successfully via Resend:", result.data?.id);
        return true;
      }

      const transporter = await getSmtpTransporter();
      const info = await transporter.sendMail({
        from: fromAddress,
        to: toAddresses.join(", "),
        cc: ccAddresses?.join(", "),
        bcc: bccAddresses?.join(", "),
        subject: options.subject,
        text: options.text,
        html: options.html,
        attachments: options.attachments,
      });

      await prisma.emailLog.update({
        where: { id: emailLog.id },
        data: {
          status: "sent",
          sentAt: new Date(),
          attemptCount: 1,
          details: {
            ...((emailLog.details as object) ?? {}),
            providerResponseId: info.messageId,
          },
        },
      });

      console.log("✅ Email sent successfully via SMTP:", info.messageId);
      return true;
    } catch (error: any) {
      await prisma.emailLog.update({
        where: { id: emailLog.id },
        data: {
          status: "failed",
          attemptCount: 1,
          details: {
            ...((emailLog.details as object) ?? {}),
            error: error.message,
          },
        },
      });
      console.error("❌ Failed to send email:", error);
      throw error;
    }
  }

  /**
   * Send OTP email
   */
  async sendOTP(to: string, otp: string, username: string): Promise<boolean> {
    return this.sendEmail({
      to,
      subject: "Your Verification Code",
      text: `Hello ${username},\n\nYour verification code is: ${otp}\n\nThis code will expire in 10 minutes.\n\nIf you didn't request this code, please ignore this email.`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Verification Code</h2>
          <p>Hello ${username},</p>
          <p>Your verification code is:</p>
          <div style="background-color: #f4f4f4; padding: 20px; text-align: center; font-size: 32px; font-weight: bold; letter-spacing: 5px; margin: 20px 0;">
            ${otp}
          </div>
          <p>This code will expire in 10 minutes.</p>
          <p style="color: #666; font-size: 14px;">If you didn't request this code, please ignore this email.</p>
        </div>
      `,
    });
  }

  /**
   * Send password reset email
   */
  async sendPasswordReset(
    to: string,
    resetUrl: string,
    username: string
  ): Promise<boolean> {
    return this.sendEmail({
      to,
      subject: "Password Reset Request",
      text: `Hello ${username},\n\nYou requested to reset your password.\n\nClick the link below to reset your password:\n${resetUrl}\n\nThis link will expire in 1 hour.\n\nIf you didn't request this, please ignore this email.`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Password Reset</h2>
          <p>Hello ${username},</p>
          <p>You requested to reset your password.</p>
          <div style="margin: 30px 0;">
            <a href="${resetUrl}" style="background-color: #007bff; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; display: inline-block;">
              Reset Password
            </a>
          </div>
          <p>Or copy and paste this link into your browser:</p>
          <p style="color: #666; word-break: break-all;">${resetUrl}</p>
          <p>This link will expire in 1 hour.</p>
          <p style="color: #666; font-size: 14px;">If you didn't request this, please ignore this email.</p>
        </div>
      `,
    });
  }

  /**
   * Send temporary password email
   */
  async sendTemporaryPassword(
    to: string,
    tempPassword: string,
    username: string
  ): Promise<boolean> {
    return this.sendEmail({
      to,
      subject: "Your Temporary Password",
      text: `Hello ${username},\n\nYour password has been reset by an administrator.\n\nYour temporary password is: ${tempPassword}\n\nPlease log in and change your password immediately.\n\nIf you did not request this, please contact support immediately.`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Temporary Password</h2>
          <p>Hello ${username},</p>
          <p>Your password has been reset by an administrator.</p>
          <p>Your temporary password is:</p>
          <div style="background-color: #f4f4f4; padding: 20px; text-align: center; font-size: 32px; font-weight: bold; letter-spacing: 5px; margin: 20px 0;">
            ${tempPassword}
          </div>
          <p>Please log in and change your password immediately.</p>
          <p style="color: #666; font-size: 14px;">If you did not request this, please contact support immediately.</p>
        </div>
      `,
    });
  }

  /**
   * Send welcome email with credentials for new Mobile Banking users
   */
  async sendWelcomeWithCredentials(
    to: string,
    firstName: string,
    username: string,
    tempPassword: string
  ): Promise<boolean> {
    const displayName = firstName || "User";

    return this.sendEmail({
      to,
      subject: "Welcome to FDH Mobile Banking - Your Account Details",
      text: `Hello ${displayName},

Welcome to FDH Mobile Banking! Your profile has been created successfully.

Your login credentials are:
Username: ${username}
Temporary Password: ${tempPassword}

IMPORTANT: For security reasons, you will be prompted to change your password upon your first successful login.

You can now log in and start using our mobile banking services.

If you did not request this account, please contact our support team immediately.

Best regards,
FDH Bank`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background-color: #007bff; color: white; padding: 20px; text-align: center;">
            <h1 style="margin: 0;">Welcome to FDH Mobile Banking</h1>
          </div>
          
          <div style="padding: 30px; background-color: #f8f9fa;">
            <p style="font-size: 16px;">Hello ${displayName},</p>
            <p style="font-size: 16px;">Your Mobile Banking profile has been <strong>created successfully</strong>!</p>
            
            <div style="background-color: white; padding: 25px; border-radius: 8px; margin: 25px 0; border-left: 4px solid #007bff;">
              <h2 style="margin-top: 0; color: #007bff;">Your Login Credentials</h2>
              
              <div style="margin: 20px 0;">
                <p style="margin: 5px 0; color: #666;">Username:</p>
                <div style="background-color: #f4f4f4; padding: 12px; border-radius: 4px; font-size: 18px; font-weight: bold; letter-spacing: 1px;">
                  ${username}
                </div>
              </div>
              
              <div style="margin: 20px 0;">
                <p style="margin: 5px 0; color: #666;">Temporary Password:</p>
                <div style="background-color: #f4f4f4; padding: 12px; border-radius: 4px; font-size: 18px; font-weight: bold; letter-spacing: 2px;">
                  ${tempPassword}
                </div>
              </div>
            </div>
            
            <div style="background-color: #fff3cd; border-left: 4px solid #ffc107; padding: 15px; margin: 20px 0; border-radius: 4px;">
              <p style="margin: 0; color: #856404;">
                <strong>⚠️ IMPORTANT:</strong> For security reasons, you will be prompted to change your password upon your first successful login.
              </p>
            </div>
            
            <div style="margin: 30px 0; text-align: center;">
              <a href="${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/login" style="background-color: #28a745; color: white; padding: 15px 40px; text-decoration: none; border-radius: 5px; display: inline-block; font-weight: bold; font-size: 16px;">
                Log In Now
              </a>
            </div>
            
            <p style="font-size: 14px; color: #666; margin-top: 30px;">
              You can now access all Mobile Banking services including:
            </p>
            <ul style="color: #666; font-size: 14px;">
              <li>Account balance inquiries</li>
              <li>Money transfers</li>
              <li>Transaction history</li>
              <li>Bill payments</li>
            </ul>
            
            <div style="background-color: #f8d7da; border-left: 4px solid #dc3545; padding: 15px; margin: 20px 0; border-radius: 4px;">
              <p style="margin: 0; color: #721c24; font-size: 14px;">
                <strong>Security Notice:</strong> If you did not request this account, please contact our support team immediately at support@fdhbank.com
              </p>
            </div>
            
            <p style="margin-top: 30px; color: #666; font-size: 14px;">
              Best regards,<br>
              <strong>FDH Bank</strong>
            </p>
          </div>
          
          <div style="background-color: #343a40; color: #fff; padding: 20px; text-align: center; font-size: 12px;">
            <p style="margin: 0;">© 2026 FDH Bank. All rights reserved.</p>
          </div>
        </div>
      `,
    });
  }

  /**
   * Send welcome email
   */
  async sendWelcome(to: string, username: string): Promise<boolean> {
    return this.sendEmail({
      to,
      subject: "Welcome to Service Manager",
      text: `Hello ${username},\n\nWelcome to Service Manager! Your account has been created successfully.\n\nYou can now log in and start using our services.\n\nThank you for joining us!`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Welcome to Service Manager!</h2>
          <p>Hello ${username},</p>
          <p>Welcome to Service Manager! Your account has been created successfully.</p>
          <p>You can now log in and start using our services.</p>
          <div style="margin: 30px 0;">
            <a href="${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/login" style="background-color: #28a745; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; display: inline-block;">
              Log In Now
            </a>
          </div>
          <p>Thank you for joining us!</p>
        </div>
      `,
    });
  }

  /**
   * Send transaction notification
   */
  async sendTransactionNotification(
    to: string,
    username: string,
    transactionDetails: {
      type: string;
      amount: string;
      currency: string;
      reference: string;
      timestamp: string;
    }
  ): Promise<boolean> {
    return this.sendEmail({
      to,
      subject: `Transaction Notification - ${transactionDetails.reference}`,
      text: `Hello ${username},\n\nTransaction ${transactionDetails.type}\nAmount: ${transactionDetails.amount} ${transactionDetails.currency}\nReference: ${transactionDetails.reference}\nDate: ${transactionDetails.timestamp}\n\nThank you for using our services.`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Transaction Notification</h2>
          <p>Hello ${username},</p>
          <div style="background-color: #f8f9fa; padding: 20px; border-radius: 5px; margin: 20px 0;">
            <table style="width: 100%;">
              <tr>
                <td style="padding: 8px 0;"><strong>Type:</strong></td>
                <td style="padding: 8px 0;">${transactionDetails.type}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0;"><strong>Amount:</strong></td>
                <td style="padding: 8px 0;">${transactionDetails.amount} ${transactionDetails.currency}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0;"><strong>Reference:</strong></td>
                <td style="padding: 8px 0;">${transactionDetails.reference}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0;"><strong>Date:</strong></td>
                <td style="padding: 8px 0;">${transactionDetails.timestamp}</td>
              </tr>
            </table>
          </div>
          <p>Thank you for using our services.</p>
        </div>
      `,
    });
  }

  /**
   * Send account statement email with file attachment (PDF/Excel/CSV)
   */
  async sendStatementEmail(
    to: string,
    accountName: string,
    accountNumber: string,
    startDate: string,
    endDate: string,
    format: 'PDF' | 'EXCEL' | 'CSV',
    filePath: string,
    filename: string
  ): Promise<boolean> {
    const isPDF = format === 'PDF';

    const subject = `Account Statement - ${accountNumber} (${format})`;

    const textMessage = isPDF
      ? `Dear ${accountName},

Your account statement for period ${startDate} to ${endDate} is attached as a PDF.

Best regards,
FDH Bank`
      : `Dear ${accountName},

Your account statement for period ${startDate} to ${endDate} is attached as ${format} format.

You can open this file with any spreadsheet application (${format === 'EXCEL' ? 'Microsoft Excel, Google Sheets, etc.' : 'Microsoft Excel, Google Sheets, any text editor, etc.'}).

Best regards,
FDH Bank`;

    const htmlMessage = isPDF
      ? `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Account Statement</h2>
          <p>Dear ${accountName},</p>
          <p>Your account statement for period <strong>${startDate}</strong> to <strong>${endDate}</strong> is attached as a PDF.</p>

          <div style="background-color: #f8f9fa; padding: 20px; border-radius: 5px; margin: 20px 0;">
            <p><strong>Account Number:</strong> ${accountNumber}</p>
            <p><strong>Statement Period:</strong> ${startDate} to ${endDate}</p>
          </div>

          <p>Best regards,<br>FDH Bank</p>
        </div>
      `
      : `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Account Statement</h2>
          <p>Dear ${accountName},</p>
          <p>Your account statement for period <strong>${startDate}</strong> to <strong>${endDate}</strong> is attached as <strong>${format}</strong> format.</p>

          <div style="background-color: #f8f9fa; padding: 20px; border-radius: 5px; margin: 20px 0;">
            <p><strong>Account Number:</strong> ${accountNumber}</p>
            <p><strong>File Format:</strong> ${format}</p>
            <p style="font-size: 14px; color: #666;">
              ${format === 'EXCEL'
        ? 'You can open this file with Microsoft Excel, Google Sheets, or any spreadsheet application.'
        : 'You can open this file with any spreadsheet application or text editor.'}
            </p>
          </div>

          <p>Best regards,<br>FDH Bank</p>
        </div>
      `;

    return this.sendEmail({
      to,
      subject,
      text: textMessage,
      html: htmlMessage,
      attachments: [
        {
          filename,
          path: filePath,
        },
      ],
    });
  }

  /**
   * Test email connection
   */
  async testConnection(): Promise<boolean> {
    const provider = await ConfigurationService.getEmailProvider();
    try {
      if (provider === "resend") {
        const resend = await getResendClient();
        // Resend doesn't have a verify endpoint; send a test ping by listing domains or just validate key presence
        console.log("✅ Resend client initialized successfully");
        return true;
      }

      const transporter = await getSmtpTransporter();
      await transporter.verify();
      console.log("✅ SMTP server connection verified");
      return true;
    } catch (error) {
      console.error("❌ Email server connection failed:", error);
      return false;
    }
  }
}

export const emailService = new EmailService();
