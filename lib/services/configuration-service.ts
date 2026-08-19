import { prisma } from "@/lib/db/prisma";
import { redis } from "@/lib/db/redis";
import crypto from "crypto";
import {
    DEFAULT_REGION,
    getCoreBankingBaseUrl,
    getRegionCurrency,
    isRegion,
    type Region,
} from "@/lib/config/region-config";
import { type StatementPdfTemplateId } from "@/lib/services/pdf/statement-templates";

const CACHE_TTL = 300; // 5 minutes
const KEY_PREFIX = "config:";
const SENSITIVE_KEYS = new Set(["smtp_password"]);

function getEncryptionKey(): Buffer | null {
    const raw = process.env.SETTINGS_ENCRYPTION_KEY;
    if (!raw) return null;
    // Derive a 256-bit key from any provided passphrase
    return crypto.createHash("sha256").update(raw).digest();
}

function isEncrypted(value: string): boolean {
    return value.startsWith("enc:");
}

function encryptValue(plaintext: string): string {
    const key = getEncryptionKey();
    if (!key) {
        console.warn("SETTINGS_ENCRYPTION_KEY not configured; storing sensitive setting unencrypted");
        return plaintext;
    }
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `enc:${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

function decryptValue(ciphertext: string): string {
    if (!isEncrypted(ciphertext)) return ciphertext;
    const key = getEncryptionKey();
    if (!key) {
        console.warn("SETTINGS_ENCRYPTION_KEY not configured; cannot decrypt sensitive setting");
        return ciphertext;
    }
    const parts = ciphertext.split(":");
    if (parts.length !== 4) return ciphertext;
    const iv = Buffer.from(parts[1], "hex");
    const authTag = Buffer.from(parts[2], "hex");
    const encrypted = Buffer.from(parts[3], "hex");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}

export class ConfigurationService {
    private static cacheKey(key: string) {
        return `${KEY_PREFIX}${key}`;
    }

    static async get(key: string): Promise<string | null> {
        try {
            const cached = await redis.get(this.cacheKey(key));
            if (cached !== null) {
                return SENSITIVE_KEYS.has(key) ? decryptValue(cached) : cached;
            }
        } catch {
            // Redis unavailable — fall through to DB
        }

        const config = await prisma.systemConfiguration.findUnique({ where: { key } });
        if (!config) return null;

        const value = SENSITIVE_KEYS.has(key) ? decryptValue(config.value) : config.value;

        try {
            await redis.setex(this.cacheKey(key), CACHE_TTL, config.value);
        } catch {
            // Redis unavailable — non-fatal
        }

        return value;
    }

    static async set(key: string, value: string, description?: string, updatedBy?: string): Promise<void> {
        const storedValue = SENSITIVE_KEYS.has(key) && value && !isEncrypted(value)
            ? encryptValue(value)
            : value;

        await prisma.systemConfiguration.upsert({
            where: { key },
            update: { value: storedValue, description, updatedBy },
            create: { key, value: storedValue, description, updatedBy },
        });

        try {
            await redis.setex(this.cacheKey(key), CACHE_TTL, storedValue);
        } catch {
            // Redis unavailable — non-fatal
        }
    }

    static async getSuspenseAccount(): Promise<string> {
        return this.getInboundSuspenseAccount();
    }

    static async getInboundSuspenseAccount(): Promise<string> {
        const account = await this.get("suspense_account_inbound");
        if (!account) {
            const oldAccount = await this.get("suspense_account");
            return oldAccount || "1520000114607";
        }
        return account;
    }

    static async getOutboundSuspenseAccount(): Promise<string> {
        return (await this.get("suspense_account_outbound")) || "1520000114608";
    }

    static async getWalletSuspenseAccount(): Promise<string> {
        return (await this.get("wallet_suspense_account")) || "1520000114607";
    }

    static async getDefaultCurrency(): Promise<string> {
        const configured = await this.get("default_currency");
        if (configured) return configured;
        const region = await this.getRegion();
        return getRegionCurrency(region);
    }

    static async getRegion(): Promise<Region> {
        try {
            const val = await this.get("region");
            if (val && isRegion(val)) return val;
            const envRegion = process.env.APP_REGION;
            if (envRegion && isRegion(envRegion)) return envRegion;
            return DEFAULT_REGION;
        } catch (err) {
            console.error("[ConfigurationService] getRegion() lookup failed; falling back to default region. " +
                "If running in Mozambique without APP_REGION set, core-banking traffic may be misrouted.", err);
            const envRegion = process.env.APP_REGION;
            return envRegion && isRegion(envRegion) ? envRegion : DEFAULT_REGION;
        }
    }

    static async getActiveCoreBankingBaseUrl(): Promise<string> {
        return getCoreBankingBaseUrl(await this.getRegion());
    }

    static async getPasswordExpiryDays(): Promise<number> {
        const val = await this.get("password_expiry_days");
        if (val === null) return 90;
        const n = parseInt(val, 10);
        return isNaN(n) || n < 0 ? 0 : n;
    }

    static async getRegistrationRequestsEnabled(): Promise<boolean> {
        const val = await this.get("registration_requests_enabled");
        if (val === null) return true;
        return val === "true" || val === "1";
    }

    static async getCardlessWithdrawalExpiryMinutes(): Promise<number> {
        try {
            const val = await this.get("cardless_withdrawal_expiry_minutes");
            if (val === null) {
                const env = process.env.CARDLESS_WITHDRAWAL_EXPIRY_MINUTES;
                const n = env ? parseInt(env, 10) : 30;
                return isNaN(n) || n <= 0 ? 30 : n;
            }
            const n = parseInt(val, 10);
            return isNaN(n) || n <= 0 ? 30 : n;
        } catch {
            const env = process.env.CARDLESS_WITHDRAWAL_EXPIRY_MINUTES;
            const n = env ? parseInt(env, 10) : 30;
            return isNaN(n) || n <= 0 ? 30 : n;
        }
    }

    static async getOtpTtlSeconds(): Promise<number> {
        try {
            const val = await this.get("otp_ttl_seconds");
            if (val === null) {
                const env = process.env.OTP_TTL_SECONDS;
                const n = env ? parseInt(env, 10) : 300;
                return isNaN(n) || n <= 0 ? 300 : n;
            }
            const n = parseInt(val, 10);
            return isNaN(n) || n <= 0 ? 300 : n;
        } catch {
            const env = process.env.OTP_TTL_SECONDS;
            const n = env ? parseInt(env, 10) : 300;
            return isNaN(n) || n <= 0 ? 300 : n;
        }
    }

    static async getOtpVerifiedTokenTtlSeconds(): Promise<number> {
        try {
            const val = await this.get("otp_verified_token_ttl_seconds");
            if (val === null) {
                const env = process.env.OTP_VERIFIED_TOKEN_TTL_SECONDS;
                const n = env ? parseInt(env, 10) : 120;
                return isNaN(n) || n <= 0 ? 120 : n;
            }
            const n = parseInt(val, 10);
            return isNaN(n) || n <= 0 ? 120 : n;
        } catch {
            const env = process.env.OTP_VERIFIED_TOKEN_TTL_SECONDS;
            const n = env ? parseInt(env, 10) : 120;
            return isNaN(n) || n <= 0 ? 120 : n;
        }
    }

    static async getOtpMaxAttempts(): Promise<number> {
        try {
            const val = await this.get("otp_max_attempts");
            if (val === null) {
                const env = process.env.OTP_MAX_ATTEMPTS;
                const n = env ? parseInt(env, 10) : 5;
                return isNaN(n) || n <= 0 ? 5 : n;
            }
            const n = parseInt(val, 10);
            return isNaN(n) || n <= 0 ? 5 : n;
        } catch {
            const env = process.env.OTP_MAX_ATTEMPTS;
            const n = env ? parseInt(env, 10) : 5;
            return isNaN(n) || n <= 0 ? 5 : n;
        }
    }

    static async getMiniStatementLimit(): Promise<number> {
        try {
            const val = await this.get("mini_statement_limit");
            if (val === null) return 10;
            const n = parseInt(val, 10);
            return isNaN(n) || n <= 0 ? 10 : n;
        } catch {
            return 10;
        }
    }

    static async getSmtpHost(): Promise<string> {
        try {
            return (await this.get("smtp_host")) || process.env.SMTP_HOST || "localhost";
        } catch {
            return process.env.SMTP_HOST || "localhost";
        }
    }

    static async getSmtpPort(): Promise<number> {
        try {
            const val = await this.get("smtp_port");
            if (val === null) {
                const env = process.env.SMTP_PORT;
                const n = env ? parseInt(env, 10) : 1025;
                return isNaN(n) || n <= 0 ? 1025 : n;
            }
            const n = parseInt(val, 10);
            return isNaN(n) || n <= 0 ? 1025 : n;
        } catch {
            const env = process.env.SMTP_PORT;
            const n = env ? parseInt(env, 10) : 1025;
            return isNaN(n) || n <= 0 ? 1025 : n;
        }
    }

    static async getSmtpSecure(): Promise<boolean> {
        try {
            const val = await this.get("smtp_secure");
            if (val === null) return process.env.SMTP_SECURE === "true";
            return val === "true" || val === "1";
        } catch {
            return process.env.SMTP_SECURE === "true";
        }
    }

    static async getSmtpUser(): Promise<string | null> {
        try {
            return (await this.get("smtp_user")) || process.env.SMTP_USER || null;
        } catch {
            return process.env.SMTP_USER || null;
        }
    }

    static async getSmtpPassword(): Promise<string | null> {
        try {
            return (await this.get("smtp_password")) || process.env.SMTP_PASSWORD || null;
        } catch {
            return process.env.SMTP_PASSWORD || null;
        }
    }

    static async getSmtpFrom(): Promise<string> {
        try {
            return (await this.get("smtp_from")) || process.env.SMTP_FROM || "noreply@servicemanager.local";
        } catch {
            return process.env.SMTP_FROM || "noreply@servicemanager.local";
        }
    }

    static async getEmailProvider(): Promise<string> {
        return (await this.get("email_provider")) || process.env.EMAIL_PROVIDER || "smtp";
    }

    static async getEmailConfig(): Promise<Record<string, string>> {
        const raw = await this.get("email_config");
        if (!raw) {
            const envConfig = process.env.EMAIL_CONFIG;
            if (envConfig) {
                try {
                    return JSON.parse(envConfig);
                } catch {
                    return {};
                }
            }
            return {};
        }
        try {
            return JSON.parse(raw);
        } catch {
            return {};
        }
    }

    static async getSmsProvider(): Promise<string> {
        return (await this.get("sms_provider")) || process.env.SMS_PROVIDER || "esb";
    }

    static async getSmsConfig(): Promise<Record<string, string>> {
        const raw = await this.get("sms_config");
        if (!raw) {
            const envConfig = process.env.SMS_CONFIG;
            if (envConfig) {
                try {
                    return JSON.parse(envConfig);
                } catch {
                    return {};
                }
            }
            return {};
        }
        try {
            return JSON.parse(raw);
        } catch {
            return {};
        }
    }

    static async getStatementPdfTemplate(): Promise<StatementPdfTemplateId> {
        const val = await this.get("statement_pdf_template");
        return val === "moz" ? "moz" : "mal";
    }
}
