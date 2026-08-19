import { redis } from "@/lib/db/redis";
import { ConfigurationService } from "@/lib/services/configuration-service";
import crypto from "crypto";

export const OtpPurpose = {
  TRANSFER: "TRANSFER",
  PASSWORD_CHANGE: "PASSWORD_CHANGE",
  MEMO_WORD: "MEMO_WORD",
  PASSWORD_RESET: "PASSWORD_RESET",
  MERCHANT_PAYMENT: "MERCHANT_PAYMENT",
  QR_PAYMENT: "QR_PAYMENT",
} as const;

export type OtpPurposeType = (typeof OtpPurpose)[keyof typeof OtpPurpose];

interface StoredOtp {
  code: string;
  attempts: number;
}

export interface VerifiedTokenPayload {
  userId: number;
  purpose: OtpPurposeType;
  metadata?: Record<string, unknown>;
}

export class OtpError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OtpError";
  }
}

export class OtpService {
  private static otpKey(purpose: OtpPurposeType, userId: number) {
    return `otp:${purpose}:${userId}`;
  }

  private static verifiedKey(token: string) {
    return `otp:verified:${token}`;
  }

  /**
   * Generate a 6-digit OTP for the given purpose + user, store in Redis with a 5-minute TTL.
   * Returns the plain code so the caller can send it via SMS/email.
   */
  static async generate(purpose: OtpPurposeType, userId: number): Promise<string> {
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const record: StoredOtp = { code, attempts: 0 };
    const ttl = await ConfigurationService.getOtpTtlSeconds();
    await redis.set(
      this.otpKey(purpose, userId),
      JSON.stringify(record),
      "EX",
      ttl
    );
    return code;
  }

  /**
   * Verify the submitted code.
   * - Enforces max 5 attempts (attempt count survives per Redis TTL).
   * - On success: deletes the OTP and returns a single-use `verifiedToken` (2-min TTL).
   * - On failure: increments attempts, preserves remaining TTL.
   * Throws `OtpError` on any failure so callers can surface the message directly.
   */
  static async verify(
    purpose: OtpPurposeType,
    userId: number,
    code: string,
    metadata?: Record<string, unknown>
  ): Promise<string> {
    const key = this.otpKey(purpose, userId);
    const raw = await redis.get(key);

    if (!raw) {
      throw new OtpError("OTP not found. Please request a new OTP.");
    }

    const record: StoredOtp = JSON.parse(raw);
    const maxAttempts = await ConfigurationService.getOtpMaxAttempts();

    if (record.attempts >= maxAttempts) {
      await redis.del(key);
      throw new OtpError("Maximum attempts exceeded. Please request a new OTP.");
    }

    if (record.code !== code) {
      record.attempts += 1;
      const ttl = await redis.ttl(key);
      await redis.set(key, JSON.stringify(record), "EX", Math.max(ttl, 1));
      const remaining = maxAttempts - record.attempts;
      throw new OtpError(
        `Invalid OTP. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
      );
    }

    // Correct code — consume OTP and issue a short-lived, single-use verifiedToken
    await redis.del(key);

    const verifiedToken = crypto.randomUUID();
    const payload: VerifiedTokenPayload = { userId, purpose, metadata };
    const verifiedTtl = await ConfigurationService.getOtpVerifiedTokenTtlSeconds();
    await redis.set(
      this.verifiedKey(verifiedToken),
      JSON.stringify(payload),
      "EX",
      verifiedTtl
    );

    return verifiedToken;
  }

  /**
   * Validate and immediately consume a verifiedToken (single-use).
   * Throws `OtpError` if the token is missing, expired, or already used.
   * Optionally pass `expectedPurpose` to guard against token reuse across flows.
   */
  static async consumeVerifiedToken(
    token: string,
    expectedPurpose?: OtpPurposeType
  ): Promise<VerifiedTokenPayload> {
    const key = this.verifiedKey(token);
    const raw = await redis.get(key);

    if (!raw) {
      throw new OtpError("Invalid or expired verification token.");
    }

    // Consume immediately — any subsequent call with the same token fails
    await redis.del(key);

    const payload = JSON.parse(raw) as VerifiedTokenPayload;

    if (expectedPurpose && payload.purpose !== expectedPurpose) {
      throw new OtpError("Verification token was issued for a different action.");
    }

    return payload;
  }
}
