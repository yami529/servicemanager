/**
 * Server-side QR payload encryption/decryption.
 *
 * The mobile app never sees this key. All QR generation and resolution
 * happens server-side. Mobile is a dumb renderer and relay.
 *
 * Uses XOR + base64 (same algorithm as legacy mobile) but with a
 * server-only secret key stored in QR_PAYLOAD_SECRET.
 */

const SECRET = process.env.QR_PAYLOAD_SECRET;

if (!SECRET) {
  console.warn(
    "[qr-payload] QR_PAYLOAD_SECRET is not set. QR payloads will use a fallback key. " +
      "Set QR_PAYLOAD_SECRET in your environment for production."
  );
}

const FALLBACK_KEY = "fdh_mobile_server_fallback_do_not_use_in_production";

function getKey(): string {
  return SECRET || FALLBACK_KEY;
}

function xorEncrypt(plain: string, key: string): number[] {
  const encrypted: number[] = [];
  for (let i = 0; i < plain.length; i++) {
    encrypted.push(
      plain.charCodeAt(i) ^ key.charCodeAt(i % key.length)
    );
  }
  return encrypted;
}

function xorDecrypt(encrypted: number[], key: string): string {
  let plain = "";
  for (let i = 0; i < encrypted.length; i++) {
    plain += String.fromCharCode(
      encrypted[i] ^ key.charCodeAt(i % key.length)
    );
  }
  return plain;
}

/**
 * Encrypt a payload object into a base64 string.
 * Includes a timestamp for future expiry validation.
 */
export function encryptQRPayload(data: Record<string, unknown>): string {
  const payload = {
    ...data,
    ts: Date.now(),
  };
  const json = JSON.stringify(payload);
  const encrypted = xorEncrypt(json, getKey());
  return Buffer.from(encrypted).toString("base64");
}

/**
 * Decrypt a base64 string back into a payload object.
 * Throws if decryption fails (invalid key, malformed JSON, etc.).
 */
export function decryptQRPayload(encrypted: string): Record<string, unknown> {
  try {
    const decoded = Buffer.from(encrypted, "base64");
    const json = xorDecrypt(Array.from(decoded), getKey());
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    throw new Error("Invalid or corrupted QR payload");
  }
}
