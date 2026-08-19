// @vitest-environment node

import { describe, it, expect } from "vitest";
import jwt from "jsonwebtoken";
import {
  signConfirmationToken,
  verifyConfirmationToken,
} from "@/lib/services/beneficiary-confirmation-token";
import { getJwtSecret } from "@/lib/auth/jwt-secret";

const basePayload = {
  userId: 42,
  beneficiaryType: "LWB_POSTPAID",
  accountNumber: "1234567",
  lookedUpName: "Jane Banda",
};

describe("beneficiary confirmation token", () => {
  it("round-trips: a token signed for a payload verifies against the same expected fields", () => {
    const token = signConfirmationToken(basePayload);
    const result = verifyConfirmationToken(token, {
      userId: basePayload.userId,
      beneficiaryType: basePayload.beneficiaryType,
      accountNumber: basePayload.accountNumber,
    });
    expect(result).toEqual({ lookedUpName: basePayload.lookedUpName });
  });

  it("returns null when accountNumber does not match", () => {
    const token = signConfirmationToken(basePayload);
    const result = verifyConfirmationToken(token, {
      userId: basePayload.userId,
      beneficiaryType: basePayload.beneficiaryType,
      accountNumber: "9999999",
    });
    expect(result).toBeNull();
  });

  it("returns null when userId does not match", () => {
    const token = signConfirmationToken(basePayload);
    const result = verifyConfirmationToken(token, {
      userId: 99,
      beneficiaryType: basePayload.beneficiaryType,
      accountNumber: basePayload.accountNumber,
    });
    expect(result).toBeNull();
  });

  it("returns null when beneficiaryType does not match", () => {
    const token = signConfirmationToken(basePayload);
    const result = verifyConfirmationToken(token, {
      userId: basePayload.userId,
      beneficiaryType: "BWB_POSTPAID",
      accountNumber: basePayload.accountNumber,
    });
    expect(result).toBeNull();
  });

  it("returns null for a malformed/garbage token", () => {
    const result = verifyConfirmationToken("not-a-real-token", {
      userId: basePayload.userId,
      beneficiaryType: basePayload.beneficiaryType,
      accountNumber: basePayload.accountNumber,
    });
    expect(result).toBeNull();
  });

  it("preserves a null lookedUpName through sign/verify", () => {
    const token = signConfirmationToken({ ...basePayload, lookedUpName: null });
    const result = verifyConfirmationToken(token, {
      userId: basePayload.userId,
      beneficiaryType: basePayload.beneficiaryType,
      accountNumber: basePayload.accountNumber,
    });
    expect(result).toEqual({ lookedUpName: null });
  });

  it("returns null for an expired token", () => {
    // signConfirmationToken hardcodes a 10m expiry, so to test expiry
    // behavior without waiting 10 real minutes, sign a token directly with
    // jwt.sign using the same secret/payload shape but an already-expired
    // duration, then confirm verifyConfirmationToken rejects it.
    const token = jwt.sign(
      { purpose: "beneficiary_confirmation", ...basePayload },
      getJwtSecret(),
      { expiresIn: "-1s" }
    );

    const result = verifyConfirmationToken(token, {
      userId: basePayload.userId,
      beneficiaryType: basePayload.beneficiaryType,
      accountNumber: basePayload.accountNumber,
    });

    expect(result).toBeNull();
  });
});
