import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Mocks ──
vi.mock("@/lib/graphql/auth-guard", () => ({
  requireAdminPermission: vi.fn(),
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn().mockResolvedValue({ approvalRequired: false }),
}));

vi.mock("@/lib/utils/rate-limit", () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock("@/lib/db/redis", () => ({
  redis: {
    get: vi.fn(),
    set: vi.fn().mockResolvedValue("OK"),
    del: vi.fn().mockResolvedValue(1),
  },
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUser: {
      findUnique: vi.fn(),
    },
    mobileUserAccount: {
      findFirst: vi.fn(),
    },
    merchant: {
      findFirst: vi.fn(),
    },
    fdhTransaction: {
      update: vi.fn(),
    },
  },
}));

vi.mock("@/lib/services/otp-service", () => ({
  OtpService: {
    generate: vi.fn().mockResolvedValue("123456"),
    verify: vi.fn().mockResolvedValue(undefined),
  },
  OtpPurpose: {
    QR_PAYMENT: "QR_PAYMENT",
  },
  OtpError: class extends Error {
    constructor(message: string) {
      super(message);
      this.name = "OtpError";
    }
  },
}));

vi.mock("@/lib/services/notifications", () => ({
  notificationService: {
    sendOTP: vi.fn().mockResolvedValue({ delivered: true, sms: true, email: false, channels: ["SMS"] }),
  },
}));

vi.mock("@/lib/services/sms", () => ({
  ESBSMSService: {
    sendOTP: vi.fn().mockResolvedValue({ success: true }),
  },
}));

vi.mock("@/lib/services/transactions/transaction-service", () => ({
  TransactionService: {
    createTransfer: vi.fn(),
  },
}));

vi.mock("crypto", () => ({
  default: {
    randomUUID: vi.fn().mockReturnValue("session-uuid"),
  },
}));

import { merchantResolvers } from "@/lib/graphql/schema/resolvers/merchant";
import { prisma } from "@/lib/db/prisma";
import { redis } from "@/lib/db/redis";
import { OtpService } from "@/lib/services/otp-service";
import { notificationService } from "@/lib/services/notifications";
import { TransactionService } from "@/lib/services/transactions/transaction-service";
import { encryptQRPayload } from "@/lib/utils/qr-payload";

const authenticatedContext = {
  userId: 42,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("resolveQRPayload", () => {
  it("decrypts a valid transfer payload", async () => {
    const encrypted = encryptQRPayload({
      type: "transfer",
      accountNumber: "1234567890",
      name: "Bob",
      amount: "100",
    });

    const result = await merchantResolvers.Query.resolveQRPayload(
      {},
      { payload: encrypted },
      { clientIp: "127.0.0.1" } as any
    );

    expect(result.type).toBe("transfer");
    expect(result.accountNumber).toBe("1234567890");
    expect(result.name).toBe("Bob");
  });

  it("throws BAD_REQUEST for an invalid payload", async () => {
    await expect(
      merchantResolvers.Query.resolveQRPayload(
        {},
        { payload: "invalid-payload" },
        { clientIp: "127.0.0.1" } as any
      )
    ).rejects.toMatchObject({
      extensions: { code: "BAD_REQUEST" },
    });
  });
});

describe("generateTransferQRPayload", () => {
  it("requires authentication", async () => {
    // Auth is no longer checked inline in the resolver - it's enforced by the
    // @auth schema directive plugin before the resolver ever runs (see
    // lib/graphql/plugins/auth-directive-plugin.ts). Calling the raw resolver
    // directly (as the rest of this file's tests do) bypasses that layer
    // entirely, so what's actually verifiable here is that the schema
    // declares the correct auth requirement for this field.
    const { schema } = await import("@/lib/graphql/schema");
    const { getDirective } = await import("@graphql-tools/utils");
    const field = schema.getMutationType()!.getFields().generateTransferQRPayload;
    const [directive] = getDirective(schema, field, "auth") ?? [];
    expect(directive).toMatchObject({ type: "MOBILE_USER" });
  }, 15000); // importing the full schema module is heavier than a typical unit test

  it("encrypts payload when account belongs to user", async () => {
    vi.mocked(prisma.mobileUserAccount.findFirst).mockResolvedValue({
      id: 1,
      accountNumber: "1234567890",
    } as any);

    const result = await merchantResolvers.Mutation.generateTransferQRPayload(
      {},
      { input: { accountNumber: "1234567890", name: "Bob" } },
      authenticatedContext as any
    );

    expect(typeof result).toBe("string");
    expect(result.length).toBeGreaterThan(0);
  });

  it("throws FORBIDDEN when account does not belong to user", async () => {
    vi.mocked(prisma.mobileUserAccount.findFirst).mockResolvedValue(null);

    await expect(
      merchantResolvers.Mutation.generateTransferQRPayload(
        {},
        { input: { accountNumber: "1234567890" } },
        authenticatedContext as any
      )
    ).rejects.toMatchObject({
      extensions: { code: "FORBIDDEN" },
    });
  });
});

describe("generateMerchantQRPayload", () => {
  it("requires a merchant user", async () => {
    vi.mocked(prisma.mobileUser.findUnique).mockResolvedValue({
      id: 1,
      context: "MOBILE_BANKING",
      customerNumber: "123",
    } as any);

    await expect(
      merchantResolvers.Mutation.generateMerchantQRPayload(
        {},
        { input: {} },
        authenticatedContext as any
      )
    ).rejects.toMatchObject({
      extensions: { code: "FORBIDDEN" },
    });
  });

  it("encrypts payload for an active merchant", async () => {
    vi.mocked(prisma.mobileUser.findUnique).mockResolvedValue({
      id: 1,
      context: "MERCHANT",
      customerNumber: "123",
      username: "merchant_user",
    } as any);
    vi.mocked(prisma.merchant.findFirst).mockResolvedValue({
      id: 1,
      name: "Alice Shop",
      isActive: true,
      paymentAccountNumber: "0001234567",
    } as any);

    const result = await merchantResolvers.Mutation.generateMerchantQRPayload(
      {},
      { input: { amount: "150.00" } },
      authenticatedContext as any
    );

    expect(typeof result).toBe("string");
    expect(result.length).toBeGreaterThan(0);
  });
});

describe("initiateQrPayment", () => {
  it("requires a positive amount", async () => {
    const encrypted = encryptQRPayload({
      type: "transfer",
      accountNumber: "1234567890",
    });

    await expect(
      merchantResolvers.Mutation.initiateQrPayment(
        {},
        { input: { payload: encrypted, sourceAccountNumber: "0000000000" } },
        authenticatedContext as any
      )
    ).rejects.toMatchObject({
      extensions: { code: "BAD_USER_INPUT" },
    });
  });

  it("creates a session and sends OTP when inputs are valid", async () => {
    const encrypted = encryptQRPayload({
      type: "transfer",
      accountNumber: "1234567890",
      amount: "250",
    });

    vi.mocked(prisma.mobileUserAccount.findFirst)
      .mockResolvedValueOnce({ id: 1, accountNumber: "0000000000", isActive: true } as any)
      .mockResolvedValueOnce({ id: 2, phoneNumber: "265999000000" } as any);

    vi.mocked(prisma.mobileUser.findUnique).mockResolvedValue({
      phoneNumber: "265999000000",
    } as any);

    const result = await merchantResolvers.Mutation.initiateQrPayment(
      {},
      { input: { payload: encrypted, sourceAccountNumber: "0000000000" } },
      authenticatedContext as any
    );

    expect(result.sessionId).toBe("session-uuid");
    expect(result.amount).toBe(250);
    expect(redis.set).toHaveBeenCalledWith(
      "qr_payment:session:session-uuid",
      expect.any(String),
      "EX",
      300
    );
    expect(notificationService.sendOTP).toHaveBeenCalledWith(
      expect.objectContaining({ phoneNumber: "265999000000" }),
      "123456"
    );
  });
});

describe("confirmQrPayment", () => {
  it("completes payment when OTP and session are valid", async () => {
    vi.mocked(redis.get).mockResolvedValue(
      JSON.stringify({
        merchantAccountNumber: "1234567890",
        sourceAccountNumber: "0000000000",
        amount: 250,
        payerUserId: 42,
        merchantName: "Bob",
      })
    );
    vi.mocked(TransactionService.createTransfer).mockResolvedValue({
      success: true,
      transaction: { id: 999 },
      message: "Payment successful",
    } as any);

    const result = await merchantResolvers.Mutation.confirmQrPayment(
      {},
      { input: { sessionId: "session-uuid", otp: "123456" } },
      authenticatedContext as any
    );

    expect(result.success).toBe(true);
    expect(result.transactionId).toBe("999");
    expect(OtpService.verify).toHaveBeenCalledWith(
      "QR_PAYMENT",
      42,
      "123456"
    );
    expect(redis.del).toHaveBeenCalledWith("qr_payment:session:session-uuid");
  });

  it("throws when session is expired", async () => {
    vi.mocked(redis.get).mockResolvedValue(null);

    await expect(
      merchantResolvers.Mutation.confirmQrPayment(
        {},
        { input: { sessionId: "session-uuid", otp: "123456" } },
        authenticatedContext as any
      )
    ).rejects.toMatchObject({
      extensions: { code: "BAD_REQUEST" },
    });
  });
});
