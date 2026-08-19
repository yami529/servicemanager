import { describe, it, expect } from "vitest";
import crypto from "crypto";
import { verifyPayloadHash } from "@/lib/approval/verify-payload";
import { normalizePayload } from "@/lib/approval/normalize-payload";
import type { ApprovalRequest } from "@/lib/approval/types";

function hash(payload: unknown): string {
  return crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

function makeRequest(overrides: Partial<ApprovalRequest> = {}): ApprovalRequest {
  const payload = { userId: "42", reason: "test" };
  return {
    _id: {} as any,
    type: "MOBILE_USER_BLOCK" as any,
    status: "FULLY_APPROVED" as any,
    targetEntityType: "MobileUser",
    targetEntityId: "42",
    payload,
    payloadHash: hash(payload),
    requestedById: "1",
    requestedBy: { name: "Admin", email: "admin@test.com" },
    requestedAt: new Date(),
    currentLevel: 1,
    requiredLevels: 1,
    expiresAt: new Date(Date.now() + 3600_000),
    votes: [],
    history: [],
    executedAt: null,
    executionResult: null,
    executionError: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe("verifyPayloadHash", () => {
  it("does not throw when payload hash matches", () => {
    const request = makeRequest();
    expect(() => verifyPayloadHash(request)).not.toThrow();
  });

  it("throws PAYLOAD_TAMPERED when payload has been modified", () => {
    const request = makeRequest();
    // Simulate a direct DB edit of the payload after the hash was stored
    (request as any).payload = { userId: "42", reason: "TAMPERED" };
    expect(() => verifyPayloadHash(request)).toThrowError("PAYLOAD_TAMPERED");
  });

  it("throws PAYLOAD_TAMPERED when payloadHash is wrong", () => {
    const request = makeRequest({ payloadHash: "deadbeef" });
    expect(() => verifyPayloadHash(request)).toThrowError("PAYLOAD_TAMPERED");
  });

  it("includes both hashes in the error message for audit", () => {
    const request = makeRequest({ payloadHash: "deadbeef" });
    try {
      verifyPayloadHash(request);
      expect.fail("should have thrown");
    } catch (err: any) {
      expect(err.message).toContain("deadbeef");
    }
  });

  it("accepts payloads where undefined was normalized to null by MongoDB", () => {
    // This is the shape that caused customer 310975 to fail: optional
    // registration fields were undefined at creation but stored as null.
    const payload = {
      customerNumber: "310975",
      requestBody: {
        service: "REGISTRATION",
        profile_name: undefined,
        company: undefined,
      },
    };
    const storedHash = hash(normalizePayload(payload));

    // Simulate the document as it comes back from MongoDB
    const retrievedPayload = {
      customerNumber: "310975",
      requestBody: {
        service: "REGISTRATION",
        profile_name: null,
        company: null,
      },
    };

    const request = makeRequest({
      payload: retrievedPayload,
      payloadHash: storedHash,
    });

    expect(() => verifyPayloadHash(request)).not.toThrow();
  });
});
