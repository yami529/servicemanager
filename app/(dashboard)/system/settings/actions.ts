"use server";

import { ConfigurationService } from "@/lib/services/configuration-service";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AuditStatus, AuditUserType, auditLogger, AuditEventType } from "@/lib/audit";
import { cookies } from "next/headers";
import { verifyToken } from "@/lib/auth/jwt";
import { ApprovalRequestType } from "@/lib/approval/types";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { isRegion } from "@/lib/config/region-config";

async function getAdminUser() {
    const cookieStore = await cookies();
    const token = cookieStore.get("admin_token")?.value;
    if (!token) return null;
    return verifyToken(token);
}

const SettingSchema = z.object({
    key: z.string().min(1),
    value: z.string().min(1),
    description: z.string().optional(),
});

export async function updateSystemSetting(prevState: unknown, formData: FormData) {
    try {
        const rawData = {
            key: formData.get("key"),
            value: formData.get("value"),
            description: formData.get("description"),
        };

        const validatedData = SettingSchema.parse(rawData);
        const admin = await getAdminUser();
        if (!admin) return { message: "Unauthorized", success: false };

        const approvalCheck = await checkApprovalRequired(
            ApprovalRequestType.SYSTEM_SETTINGS_UPDATE,
            validatedData,
            String(admin.userId),
            (admin as any).name || null,
            (admin as any).email || admin.username || "",
            "SystemSetting",
            validatedData.key
        );

        if (approvalCheck.approvalRequired) {
            return { success: false, approvalRequired: true, message: approvalCheck.message };
        }
        
        // Get old value for audit
        const oldValue = await ConfigurationService.get(validatedData.key);

        await ConfigurationService.set(
            validatedData.key,
            validatedData.value,
            validatedData.description || undefined
        );

        // Audit log
        auditLogger.log({
            eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
            userId: admin?.userId,
            username: admin?.username,
            userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
            action: `Updated system setting: ${validatedData.key}`,
            entityType: "SystemConfiguration",
            entityId: validatedData.key,
            status: AuditStatus.SUCCESS,
            details: {
                oldValue,
                newValue: validatedData.value,
                description: validatedData.description
            }
        });

        revalidatePath("/system/settings");

        return { message: "Setting updated successfully", success: true };
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Failed to update setting";
        return { message, success: false };
    }
}

export async function updateWalletSuspenseAccount(prevState: unknown, formData: FormData) {
    try {
        const account = formData.get("wallet_suspense_account") as string;

        if (!account || !account.trim()) {
            return { message: "Wallet suspense account is required", success: false };
        }

        const admin = await getAdminUser();
        if (!admin) return { message: "Unauthorized", success: false };

        const approvalCheck = await checkApprovalRequired(
            ApprovalRequestType.SYSTEM_SETTINGS_UPDATE,
            { settings: [{ key: "wallet_suspense_account", value: account }] },
            String(admin.userId),
            (admin as any).name || null,
            (admin as any).email || admin.username || "",
            "SystemSetting",
            "wallet_suspense_account"
        );

        if (approvalCheck.approvalRequired) {
            return { success: false, approvalRequired: true, message: approvalCheck.message };
        }

        const oldValue = await ConfigurationService.get("wallet_suspense_account");

        await ConfigurationService.set(
            "wallet_suspense_account",
            account.trim(),
            "Suspense account for wallet transfers and fund reservations"
        );

        auditLogger.log({
            eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
            userId: admin?.userId,
            username: admin?.username,
            userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
            action: "Updated wallet suspense account",
            entityType: "SystemConfiguration",
            entityId: "wallet_suspense_account",
            status: AuditStatus.SUCCESS,
            details: { old: oldValue, new: account.trim() }
        });

        revalidatePath("/system/settings");

        return { message: "Wallet suspense account updated successfully", success: true };
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Failed to update wallet suspense account";
        return { message, success: false };
    }
}

export async function updateDefaultCurrency(prevState: unknown, formData: FormData) {
    try {
        const currency = (formData.get("default_currency") as string)?.trim().toUpperCase();

        if (!currency || currency.length !== 3) {
            return { message: "Currency must be a 3-letter ISO code (e.g. MWK)", success: false };
        }

        const admin = await getAdminUser();
        if (!admin) return { message: "Unauthorized", success: false };

        const approvalCheck = await checkApprovalRequired(
            ApprovalRequestType.SYSTEM_SETTINGS_UPDATE,
            { settings: [{ key: "default_currency", value: currency }] },
            String(admin.userId),
            (admin as any).name || null,
            (admin as any).email || admin.username || "",
            "SystemSetting",
            "default_currency"
        );

        if (approvalCheck.approvalRequired) {
            return { success: false, approvalRequired: true, message: approvalCheck.message };
        }

        const oldValue = await ConfigurationService.get("default_currency");

        await ConfigurationService.set(
            "default_currency",
            currency,
            "ISO 4217 currency code used as the system default"
        );

        auditLogger.log({
            eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
            userId: admin?.userId,
            username: admin?.username,
            userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
            action: "Updated default currency",
            entityType: "SystemConfiguration",
            entityId: "default_currency",
            status: AuditStatus.SUCCESS,
            details: { old: oldValue, new: currency },
        });

        revalidatePath("/system/settings");

        return { message: `Default currency updated to ${currency}`, success: true };
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Failed to update default currency";
        return { message, success: false };
    }
}

export async function updateRegion(prevState: unknown, formData: FormData) {
    try {
        const region = (formData.get("region") as string)?.trim().toLowerCase();

        if (!region || !isRegion(region)) {
            return { message: "Region must be either Malawi or Mozambique", success: false };
        }

        const admin = await getAdminUser();
        if (!admin) return { message: "Unauthorized", success: false };

        const approvalCheck = await checkApprovalRequired(
            ApprovalRequestType.SYSTEM_SETTINGS_UPDATE,
            { settings: [{ key: "region", value: region }] },
            String(admin.userId),
            (admin as any).name || null,
            (admin as any).email || admin.username || "",
            "SystemSetting",
            "region"
        );

        if (approvalCheck.approvalRequired) {
            return { success: false, approvalRequired: true, message: approvalCheck.message };
        }

        const oldValue = await ConfigurationService.get("region");

        await ConfigurationService.set(
            "region",
            region,
            "Active core-banking region (selects which T24/IRIS host the ESB client targets)"
        );

        auditLogger.log({
            eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
            userId: admin?.userId,
            username: admin?.username,
            userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
            action: "Updated active region",
            entityType: "SystemConfiguration",
            entityId: "region",
            status: AuditStatus.SUCCESS,
            details: { old: oldValue, new: region },
        });

        revalidatePath("/system/settings");

        return { message: `Region updated to ${region}`, success: true };
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Failed to update region";
        return { message, success: false };
    }
}

export async function updateSecurityPolicy(prevState: unknown, formData: FormData) {
    try {
        const raw = formData.get("password_expiry_days");
        const expiryDays = raw !== null ? String(raw).trim() : "";

        const n = parseInt(expiryDays, 10);
        if (isNaN(n) || n < 0) {
            return { message: "Password expiry days must be a non-negative number", success: false };
        }

        const admin = await getAdminUser();
        if (!admin) return { message: "Unauthorized", success: false };

        const approvalCheck = await checkApprovalRequired(
            ApprovalRequestType.SYSTEM_SETTINGS_UPDATE,
            { settings: [{ key: "password_expiry_days", value: String(n) }] },
            String(admin.userId),
            (admin as any).name || null,
            (admin as any).email || admin.username || "",
            "SystemSetting",
            "password_expiry_days"
        );

        if (approvalCheck.approvalRequired) {
            return { success: false, approvalRequired: true, message: approvalCheck.message };
        }

        const oldValue = await ConfigurationService.get("password_expiry_days");

        await ConfigurationService.set(
            "password_expiry_days",
            String(n),
            "Number of days before admin passwords expire. 0 = disabled."
        );

        auditLogger.log({
            eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
            userId: admin?.userId,
            username: admin?.username,
            userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
            action: "Updated password expiry policy",
            entityType: "SystemConfiguration",
            entityId: "password_expiry_days",
            status: AuditStatus.SUCCESS,
            details: { oldValue, newValue: String(n) },
        });

        revalidatePath("/system/settings");

        return { message: "Security policy updated successfully", success: true };
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Failed to update security policy";
        return { message, success: false };
    }
}

export async function updateRegistrationRequestsEnabled(prevState: unknown, formData: FormData) {
    try {
        const enabled = formData.get("enabled") === "true";
        const value = enabled ? "true" : "false";

        const admin = await getAdminUser();
        if (!admin) return { message: "Unauthorized", success: false };

        const approvalCheck = await checkApprovalRequired(
            ApprovalRequestType.SYSTEM_SETTINGS_UPDATE,
            { settings: [{ key: "registration_requests_enabled", value }] },
            String(admin.userId),
            (admin as any).name || null,
            (admin as any).email || admin.username || "",
            "SystemSetting",
            "registration_requests_enabled"
        );

        if (approvalCheck.approvalRequired) {
            return { success: false, approvalRequired: true, message: approvalCheck.message };
        }

        const oldValue = await ConfigurationService.get("registration_requests_enabled");

        await ConfigurationService.set(
            "registration_requests_enabled",
            value,
            "Whether admin portal registration requests are accepted."
        );

        auditLogger.log({
            eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
            userId: admin?.userId,
            username: admin?.username,
            userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
            action: `Updated admin registration requests setting`,
            entityType: "SystemConfiguration",
            entityId: "registration_requests_enabled",
            status: AuditStatus.SUCCESS,
            details: { oldValue, newValue: value },
        });

        revalidatePath("/system/settings");

        return { message: `Registration requests ${enabled ? "enabled" : "disabled"}`, success: true, enabled };
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Failed to update registration setting";
        return { message, success: false };
    }
}

export async function updateOutboundSuspenseAccount(prevState: unknown, formData: FormData) {
    try {
        const account = (formData.get("outbound_suspense_account") as string)?.trim();
        if (!account) {
            return { message: "Outbound suspense account is required", success: false };
        }

        const admin = await getAdminUser();
        if (!admin) return { message: "Unauthorized", success: false };

        const approvalCheck = await checkApprovalRequired(
            ApprovalRequestType.SYSTEM_SETTINGS_UPDATE,
            { settings: [{ key: "outbound_suspense_account", value: account }] },
            String(admin.userId),
            (admin as any).name || null,
            (admin as any).email || admin.username || "",
            "SystemSetting",
            "outbound_suspense_account"
        );

        if (approvalCheck.approvalRequired) {
            return { success: false, approvalRequired: true, message: approvalCheck.message };
        }

        const oldValue = await ConfigurationService.get("outbound_suspense_account");

        await ConfigurationService.set(
            "outbound_suspense_account",
            account,
            "Suspense account used for outbound bank transfers and external payments"
        );

        auditLogger.log({
            eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
            userId: admin?.userId,
            username: admin?.username,
            userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
            action: "Updated outbound suspense account",
            entityType: "SystemConfiguration",
            entityId: "outbound_suspense_account",
            status: AuditStatus.SUCCESS,
            details: { old: oldValue, new: account },
        });

        revalidatePath("/system/settings");

        return { message: "Outbound suspense account updated successfully", success: true };
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Failed to update outbound suspense account";
        return { message, success: false };
    }
}

export async function updateOtpPolicy(prevState: unknown, formData: FormData) {
    try {
        const otpTtlSeconds = parseInt(String(formData.get("otp_ttl_seconds")), 10);
        const otpMaxAttempts = parseInt(String(formData.get("otp_max_attempts")), 10);
        const otpVerifiedTokenTtlSeconds = parseInt(String(formData.get("otp_verified_token_ttl_seconds")), 10);

        if (isNaN(otpTtlSeconds) || otpTtlSeconds <= 0) {
            return { message: "OTP TTL must be a positive number of seconds", success: false };
        }
        if (isNaN(otpMaxAttempts) || otpMaxAttempts <= 0) {
            return { message: "OTP max attempts must be a positive number", success: false };
        }
        if (isNaN(otpVerifiedTokenTtlSeconds) || otpVerifiedTokenTtlSeconds <= 0) {
            return { message: "Verified token TTL must be a positive number of seconds", success: false };
        }

        const admin = await getAdminUser();
        if (!admin) return { message: "Unauthorized", success: false };

        const settings = [
            { key: "otp_ttl_seconds", value: String(otpTtlSeconds) },
            { key: "otp_max_attempts", value: String(otpMaxAttempts) },
            { key: "otp_verified_token_ttl_seconds", value: String(otpVerifiedTokenTtlSeconds) },
        ];

        const approvalCheck = await checkApprovalRequired(
            ApprovalRequestType.SYSTEM_SETTINGS_UPDATE,
            { settings },
            String(admin.userId),
            (admin as any).name || null,
            (admin as any).email || admin.username || "",
            "SystemSetting",
            "otp_policy"
        );

        if (approvalCheck.approvalRequired) {
            return { success: false, approvalRequired: true, message: approvalCheck.message };
        }

        await ConfigurationService.set("otp_ttl_seconds", String(otpTtlSeconds), "OTP lifetime in seconds");
        await ConfigurationService.set("otp_max_attempts", String(otpMaxAttempts), "Maximum allowed OTP verification attempts");
        await ConfigurationService.set("otp_verified_token_ttl_seconds", String(otpVerifiedTokenTtlSeconds), "Verified OTP token lifetime in seconds");

        auditLogger.log({
            eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
            userId: admin?.userId,
            username: admin?.username,
            userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
            action: "Updated OTP policy",
            entityType: "SystemConfiguration",
            entityId: "otp_policy",
            status: AuditStatus.SUCCESS,
            details: { settings },
        });

        revalidatePath("/system/settings");

        return { message: "OTP policy updated successfully", success: true };
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Failed to update OTP policy";
        return { message, success: false };
    }
}

export async function updateCardlessWithdrawalSettings(prevState: unknown, formData: FormData) {
    try {
        const expiryMinutes = parseInt(String(formData.get("cardless_withdrawal_expiry_minutes")), 10);
        if (isNaN(expiryMinutes) || expiryMinutes <= 0) {
            return { message: "PIN expiry must be a positive number of minutes", success: false };
        }

        const admin = await getAdminUser();
        if (!admin) return { message: "Unauthorized", success: false };

        const approvalCheck = await checkApprovalRequired(
            ApprovalRequestType.SYSTEM_SETTINGS_UPDATE,
            { settings: [{ key: "cardless_withdrawal_expiry_minutes", value: String(expiryMinutes) }] },
            String(admin.userId),
            (admin as any).name || null,
            (admin as any).email || admin.username || "",
            "SystemSetting",
            "cardless_withdrawal_expiry_minutes"
        );

        if (approvalCheck.approvalRequired) {
            return { success: false, approvalRequired: true, message: approvalCheck.message };
        }

        const oldValue = await ConfigurationService.get("cardless_withdrawal_expiry_minutes");

        await ConfigurationService.set(
            "cardless_withdrawal_expiry_minutes",
            String(expiryMinutes),
            "Cardless withdrawal PIN expiry time in minutes"
        );

        auditLogger.log({
            eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
            userId: admin?.userId,
            username: admin?.username,
            userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
            action: "Updated cardless withdrawal settings",
            entityType: "SystemConfiguration",
            entityId: "cardless_withdrawal_expiry_minutes",
            status: AuditStatus.SUCCESS,
            details: { oldValue, newValue: String(expiryMinutes) },
        });

        revalidatePath("/system/settings");

        return { message: "Cardless withdrawal settings updated successfully", success: true };
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Failed to update cardless withdrawal settings";
        return { message, success: false };
    }
}

export async function updateMiniStatementSettings(prevState: unknown, formData: FormData) {
    try {
        const limit = parseInt(String(formData.get("mini_statement_limit")), 10);
        if (isNaN(limit) || limit <= 0) {
            return { message: "Mini-statement limit must be a positive number", success: false };
        }

        const admin = await getAdminUser();
        if (!admin) return { message: "Unauthorized", success: false };

        const approvalCheck = await checkApprovalRequired(
            ApprovalRequestType.SYSTEM_SETTINGS_UPDATE,
            { settings: [{ key: "mini_statement_limit", value: String(limit) }] },
            String(admin.userId),
            (admin as any).name || null,
            (admin as any).email || admin.username || "",
            "SystemSetting",
            "mini_statement_limit"
        );

        if (approvalCheck.approvalRequired) {
            return { success: false, approvalRequired: true, message: approvalCheck.message };
        }

        const oldValue = await ConfigurationService.get("mini_statement_limit");

        await ConfigurationService.set(
            "mini_statement_limit",
            String(limit),
            "Maximum number of transactions returned in mini-statements"
        );

        auditLogger.log({
            eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
            userId: admin?.userId,
            username: admin?.username,
            userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
            action: "Updated mini-statement limit",
            entityType: "SystemConfiguration",
            entityId: "mini_statement_limit",
            status: AuditStatus.SUCCESS,
            details: { oldValue, newValue: String(limit) },
        });

        revalidatePath("/system/settings");

        return { message: "Mini-statement limit updated successfully", success: true };
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Failed to update mini-statement limit";
        return { message, success: false };
    }
}

export async function updateSmsSettings(prevState: unknown, formData: FormData) {
    try {
        const provider = (formData.get("sms_provider") as string)?.trim().toLowerCase();
        if (!provider) {
            return { message: "SMS provider is required", success: false };
        }

        const admin = await getAdminUser();
        if (!admin) return { message: "Unauthorized", success: false };

        // Collect provider-specific config fields from form data
        const config: Record<string, string> = {};
        formData.forEach((value, key) => {
            if (key.startsWith("sms_config_")) {
                const configKey = key.replace("sms_config_", "");
                config[configKey] = String(value).trim();
            }
        });

        const settings = [
            { key: "sms_provider", value: provider },
            { key: "sms_config", value: JSON.stringify(config) },
        ];

        const approvalCheck = await checkApprovalRequired(
            ApprovalRequestType.SYSTEM_SETTINGS_UPDATE,
            { settings },
            String(admin.userId),
            (admin as any).name || null,
            (admin as any).email || admin.username || "",
            "SystemSetting",
            "sms_settings"
        );

        if (approvalCheck.approvalRequired) {
            return { success: false, approvalRequired: true, message: approvalCheck.message };
        }

        await ConfigurationService.set("sms_provider", provider, "Active SMS provider");
        await ConfigurationService.set("sms_config", JSON.stringify(config), "Provider-specific SMS configuration");

        auditLogger.log({
            eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
            userId: admin?.userId,
            username: admin?.username,
            userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
            action: "Updated SMS settings",
            entityType: "SystemConfiguration",
            entityId: "sms_settings",
            status: AuditStatus.SUCCESS,
            details: { provider, configKeys: Object.keys(config) },
        });

        revalidatePath("/system/settings");

        return { message: "SMS settings updated successfully", success: true };
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Failed to update SMS settings";
        return { message, success: false };
    }
}

export async function testEmailSettings(prevState: unknown, formData: FormData) {
    try {
        const testAddress = (formData.get("test_email_address") as string)?.trim();
        if (!testAddress) {
            return { message: "Test email address is required", success: false };
        }

        const admin = await getAdminUser();
        if (!admin) return { message: "Unauthorized", success: false };

        const { emailService } = await import("@/lib/services/email");
        await emailService.sendEmail({
            to: testAddress,
            subject: "Service Manager Email Test",
            text: `This is a test email from Service Manager sent at ${new Date().toISOString()}.`,
            html: `<p>This is a test email from Service Manager sent at ${new Date().toISOString()}.</p>`,
        });

        return { message: `Test email sent to ${testAddress}`, success: true };
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Failed to send test email";
        return { message, success: false };
    }
}

export async function updateEmailSettings(prevState: unknown, formData: FormData) {
    try {
        const provider = (formData.get("email_provider") as string)?.trim().toLowerCase();
        if (!provider) return { message: "Email provider is required", success: false };

        const from = (formData.get("smtp_from") as string)?.trim();
        if (!from) return { message: "Sender email address is required", success: false };

        const admin = await getAdminUser();
        if (!admin) return { message: "Unauthorized", success: false };

        // Collect provider-specific config fields
        const config: Record<string, string> = {};
        formData.forEach((value, key) => {
            if (key.startsWith("email_config_")) {
                const configKey = key.replace("email_config_", "");
                config[configKey] = String(value).trim();
            }
        });

        // For SMTP, also store legacy keys so other parts of the system can read them
        const legacyKeys: Record<string, string> = {};
        if (provider === "smtp") {
            legacyKeys.smtp_host = config.host || "";
            legacyKeys.smtp_port = config.port || "";
            legacyKeys.smtp_secure = config.secure || "false";
            legacyKeys.smtp_user = config.user || "";
            // Preserve existing password if blank
            if (!config.password) {
                const existing = await ConfigurationService.getEmailConfig();
                config.password = existing.password || "";
            }
            legacyKeys.smtp_password = config.password || "";
        }

        const settings = [
            { key: "email_provider", value: provider },
            { key: "email_config", value: JSON.stringify(config) },
            { key: "smtp_from", value: from },
            ...Object.entries(legacyKeys).map(([key, value]) => ({ key, value })),
        ];

        const approvalCheck = await checkApprovalRequired(
            ApprovalRequestType.SYSTEM_SETTINGS_UPDATE,
            { settings },
            String(admin.userId),
            (admin as any).name || null,
            (admin as any).email || admin.username || "",
            "SystemSetting",
            "email_settings"
        );

        if (approvalCheck.approvalRequired) {
            return { success: false, approvalRequired: true, message: approvalCheck.message };
        }

        await ConfigurationService.set("email_provider", provider, "Active email provider");
        await ConfigurationService.set("email_config", JSON.stringify(config), "Provider-specific email configuration");
        await ConfigurationService.set("smtp_from", from, "Default sender email address");

        for (const [key, value] of Object.entries(legacyKeys)) {
            await ConfigurationService.set(key, value);
        }

        auditLogger.log({
            eventType: AuditEventType.ADMIN_CONFIG_CHANGED,
            userId: admin?.userId,
            username: admin?.username,
            userType: admin ? AuditUserType.ADMIN : AuditUserType.SYSTEM,
            action: "Updated email settings",
            entityType: "SystemConfiguration",
            entityId: "email_settings",
            status: AuditStatus.SUCCESS,
            details: { provider, settings: settings.map(s => s.key) },
        });

        revalidatePath("/system/settings");

        return { message: "Email settings updated successfully", success: true };
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Failed to update email settings";
        return { message, success: false };
    }
}
