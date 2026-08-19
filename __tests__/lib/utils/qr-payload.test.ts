import { describe, it, expect } from "vitest";
import {
  encryptQRPayload,
  decryptQRPayload,
} from "@/lib/utils/qr-payload";

describe("qr-payload", () => {
  it("encrypts and decrypts a transfer payload", () => {
    const payload = {
      type: "transfer",
      accountNumber: "1234567890",
      name: "Bob",
      amount: "250.00",
    };

    const encrypted = encryptQRPayload(payload);
    expect(typeof encrypted).toBe("string");
    expect(encrypted.length).toBeGreaterThan(0);

    const decrypted = decryptQRPayload(encrypted);
    expect(decrypted.type).toBe("transfer");
    expect(decrypted.accountNumber).toBe("1234567890");
    expect(decrypted.name).toBe("Bob");
    expect(decrypted.amount).toBe("250.00");
    expect(decrypted.ts).toBeDefined();
  });

  it("encrypts and decrypts a merchant payload", () => {
    const payload = {
      type: "merchant",
      username: "shop_user",
      account: "0009876543",
      merchantName: "Alice Shop",
      amount: "150.00",
    };

    const encrypted = encryptQRPayload(payload);
    const decrypted = decryptQRPayload(encrypted);
    expect(decrypted.type).toBe("merchant");
    expect(decrypted.username).toBe("shop_user");
    expect(decrypted.account).toBe("0009876543");
    expect(decrypted.merchantName).toBe("Alice Shop");
  });

  it("throws on invalid or corrupted payloads", () => {
    expect(() => decryptQRPayload("not-valid-base64!!!")).toThrow(
      "Invalid or corrupted QR payload"
    );
  });
});
