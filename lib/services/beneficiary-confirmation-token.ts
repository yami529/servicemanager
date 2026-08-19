import jwt from "jsonwebtoken";
import { getJwtSecret } from "@/lib/auth/jwt-secret";

const CONFIRMATION_PURPOSE = "beneficiary_confirmation";

interface ConfirmationTokenPayload {
  purpose: typeof CONFIRMATION_PURPOSE;
  userId: number;
  beneficiaryType: string;
  accountNumber: string;
  lookedUpName: string | null;
}

export function signConfirmationToken(payload: {
  userId: number;
  beneficiaryType: string;
  accountNumber: string;
  lookedUpName: string | null;
}): string {
  // @ts-ignore - TypeScript overload issue with jwt.sign, same as lib/auth/jwt.ts
  return jwt.sign(
    { purpose: CONFIRMATION_PURPOSE, ...payload },
    getJwtSecret(),
    { expiresIn: "10m" }
  );
}

export function verifyConfirmationToken(
  token: string,
  expected: { userId: number; beneficiaryType: string; accountNumber: string }
): { lookedUpName: string | null } | null {
  try {
    // @ts-ignore - TypeScript overload issue with jwt.verify, same as lib/auth/jwt.ts
    const decoded = jwt.verify(token, getJwtSecret()) as ConfirmationTokenPayload;
    if (
      decoded.purpose !== CONFIRMATION_PURPOSE ||
      decoded.userId !== expected.userId ||
      decoded.beneficiaryType !== expected.beneficiaryType ||
      decoded.accountNumber !== expected.accountNumber
    ) {
      return null;
    }
    return { lookedUpName: decoded.lookedUpName };
  } catch {
    return null;
  }
}
