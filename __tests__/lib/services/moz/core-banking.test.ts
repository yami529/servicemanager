// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";
import { MozCoreBankingService } from "@/lib/services/moz/core-banking";
import type { TransferRequest } from "@/lib/services/core-banking";

vi.mock("@/lib/services/moz/orders", () => ({
  irisOrderService: {
    createFundsTransfer: vi.fn(),
  },
}));

vi.mock("@/lib/services/moz/reference", () => ({
  irisReferenceService: {
    getRecentTransactions: vi.fn(),
    getAccountDetails: vi.fn(),
    getAccountStatement: vi.fn(),
  },
}));

vi.mock("@/lib/services/configuration-service", () => ({
  ConfigurationService: {
    getRegion: vi.fn().mockReturnValue("mozambique"),
    getMiniStatementLimit: vi.fn(),
  },
}));

vi.mock("@/lib/utils/t24-errors", () => ({
  formatT24Error: vi.fn((error: any) => ({
    message: error?.message || "Banking system error occurred",
    code: error?.code || "T24_API_ERROR",
  })),
}));

import { irisOrderService } from "@/lib/services/moz/orders";
import { irisReferenceService } from "@/lib/services/moz/reference";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { formatT24Error } from "@/lib/utils/t24-errors";

const baseRequest: TransferRequest = {
  fromAccount: "10000448",
  toAccount: "10000629",
  amount: "1000.00",
  currency: "MZN",
  reference: "TXN-123",
  description: "Test transfer",
  transferType: "AC",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(ConfigurationService.getMiniStatementLimit).mockResolvedValue(5);
});

describe("MozCoreBankingService.transferFunds", () => {
  it("returns success with coreReference on a live IRIS response", async () => {
    vi.mocked(irisOrderService.createFundsTransfer).mockResolvedValue({
      ok: true,
      status: 200,
      raw: "",
      data: {
        header: { status: "success", id: "FT26069RYR6G" },
        body: { id: "FT26069RYR6G", uniqueIdentifier: "UNIQ-1" },
      },
    });

    const service = new MozCoreBankingService();
    const result = await service.transferFunds(baseRequest);

    expect(irisOrderService.createFundsTransfer).toHaveBeenCalledWith({
      debitAccountNumber: baseRequest.fromAccount,
      debitCurrency: baseRequest.currency,
      debitAmount: baseRequest.amount,
      creditAccountNumber: baseRequest.toAccount,
      creditCurrency: baseRequest.currency,
      transactionType: baseRequest.transferType,
      paymentDetails: baseRequest.description,
    });

    expect(result).toEqual({
      success: true,
      coreReference: "FT26069RYR6G",
      externalReference: "UNIQ-1",
      message: "Transfer initiated successfully",
    });
  });

  it("returns failure when IRIS reports a business error", async () => {
    const irisError = {
      header: { status: "failed", id: "ERR-1" },
      body: { id: "ERR-1" },
      error: {
        errorDetails: [{ code: "E-INSUFFICIENT-FUNDS", message: "Insufficient funds" }],
      },
    };

    vi.mocked(irisOrderService.createFundsTransfer).mockResolvedValue({
      ok: false,
      status: 200,
      raw: JSON.stringify(irisError),
      data: irisError,
    });

    vi.mocked(formatT24Error).mockReturnValue({
      message: "Insufficient funds in your account",
      code: "E-INSUFFICIENT-FUNDS",
    });

    const service = new MozCoreBankingService();
    const result = await service.transferFunds(baseRequest);

    expect(result).toEqual({
      success: false,
      message: "Insufficient funds",
      errorCode: "E-INSUFFICIENT-FUNDS",
      coreReference: "ERR-1",
    });
  });

  it("returns failure when the IRIS response transactionStatus is Error", async () => {
    const irisResponse = {
      header: { status: "success", transactionStatus: "Error", id: "ERR-2" },
      body: { id: "ERR-2" },
    };

    vi.mocked(irisOrderService.createFundsTransfer).mockResolvedValue({
      ok: true,
      status: 200,
      raw: JSON.stringify(irisResponse),
      data: irisResponse,
    });

    vi.mocked(formatT24Error).mockReturnValue({
      message: "A banking system error occurred. Please try again.",
      code: "T24_API_ERROR",
    });

    const service = new MozCoreBankingService();
    const result = await service.transferFunds(baseRequest);

    expect(result.success).toBe(false);
    expect(result.errorCode).toBe("IRIS_ERROR");
    expect(result.coreReference).toBe("ERR-2");
  });

  it("combines multiple IRIS error messages into one response", async () => {
    const irisError = {
      header: { status: "failed", id: "ERR-3" },
      body: { id: "ERR-3" },
      error: {
        errorDetails: [
          { code: "E-156320", message: "ACCOUNT RECORD MISSING 10000448", fieldName: "debitAccountNumber" },
          { code: "E-157816", message: "ONLY ONE AMOUNT CAN BE ENTERED", fieldName: "creditAmount" },
        ],
      },
    };

    vi.mocked(irisOrderService.createFundsTransfer).mockResolvedValue({
      ok: false,
      status: 200,
      raw: JSON.stringify(irisError),
      data: irisError,
    });

    const service = new MozCoreBankingService();
    const result = await service.transferFunds(baseRequest);

    expect(result.success).toBe(false);
    expect(result.message).toBe(
      "ACCOUNT RECORD MISSING 10000448; ONLY ONE AMOUNT CAN BE ENTERED"
    );
    expect(result.errorCode).toBe("E-156320");
    expect(result.coreReference).toBe("ERR-3");
  });

  it("returns failure when createFundsTransfer throws", async () => {
    const networkError = new Error("ECONNREFUSED");
    vi.mocked(irisOrderService.createFundsTransfer).mockRejectedValue(networkError);

    vi.mocked(formatT24Error).mockReturnValue({
      message: "Banking system is temporarily unavailable",
      code: "OFFLINE",
    });

    const service = new MozCoreBankingService();
    const result = await service.transferFunds(baseRequest);

    expect(result).toEqual({
      success: false,
      message: "Banking system is temporarily unavailable",
      errorCode: "OFFLINE",
    });
  });
});

describe("MozCoreBankingService.getTransactions", () => {
  it("uses the configured mini-statement limit when calling IRIS", async () => {
    vi.mocked(irisReferenceService.getRecentTransactions).mockResolvedValue({
      ok: true,
      status: 200,
      raw: "",
      data: {
        header: { status: "success" },
        body: [],
      },
    });

    const service = new MozCoreBankingService();
    await service.getTransactions("10000448");

    expect(irisReferenceService.getRecentTransactions).toHaveBeenCalledWith("10000448", 5);
  });

  it("returns success with empty transactions when IRIS reports TGVCP-007 no records", async () => {
    vi.mocked(irisReferenceService.getRecentTransactions).mockResolvedValue({
      ok: false,
      status: 200,
      raw: JSON.stringify({
        header: { status: "failed" },
        error: { code: "TGVCP-007", message: "No records were found that matched the selection criteria", type: "BUSINESS" },
      }),
      data: {
        header: { status: "failed" },
        error: { code: "TGVCP-007", message: "No records were found that matched the selection criteria", type: "BUSINESS" } as any,
      },
    });

    const service = new MozCoreBankingService();
    const result = await service.getTransactions("10000448");

    expect(result.ok).toBe(true);
    expect(result.data?.transactions).toEqual([]);
  });

  it("returns success with empty transactions when IRIS has no records", async () => {
    vi.mocked(irisReferenceService.getRecentTransactions).mockResolvedValue({
      ok: true,
      status: 200,
      raw: "",
      data: {
        header: { status: "success" },
        body: [],
      },
    });

    const service = new MozCoreBankingService();
    const result = await service.getTransactions("10000448");

    expect(result.ok).toBe(true);
    expect(result.data?.transactions).toEqual([]);
  });

  it("normalizes and sorts IRIS transactions newest first", async () => {
    vi.mocked(irisReferenceService.getRecentTransactions).mockResolvedValue({
      ok: true,
      status: 200,
      raw: "",
      data: {
        header: { status: "success" },
        body: [
          {
            transactionId: "TXN-1",
            bookingDate: "2026-03-01",
            amount: "100",
            type: "debit",
            description: "Older",
            currency: "MZN",
          },
          {
            transactionId: "TXN-2",
            bookingDate: "2026-03-10",
            amount: "200",
            type: "credit",
            description: "Newer",
            currency: "MZN",
          },
        ],
      },
    });

    const service = new MozCoreBankingService();
    const result = await service.getTransactions("10000448");

    expect(result.ok).toBe(true);
    expect(result.data?.transactions.map((t) => t.transactionId)).toEqual(["TXN-2", "TXN-1"]);
  });

  it("returns failure when IRIS reports an error", async () => {
    vi.mocked(irisReferenceService.getRecentTransactions).mockResolvedValue({
      ok: false,
      status: 400,
      raw: JSON.stringify({ error: { errorDetails: [{ message: "Invalid account" }] } }),
      data: {
        header: { status: "failed" },
        error: { errorDetails: [{ message: "Invalid account" }] },
      },
    });

    vi.mocked(formatT24Error).mockReturnValue({
      message: "Invalid account",
      code: "INVALID_ACCOUNT",
    });

    const service = new MozCoreBankingService();
    const result = await service.getTransactions("10000448");

    expect(result.ok).toBe(false);
    expect(result.error).toBe("Invalid account");
  });

  it("limits results to the configured mini-statement limit", async () => {
    const transactions = Array.from({ length: 10 }, (_, i) => ({
      transactionId: `TXN-${i + 1}`,
      bookingDate: `2026-03-${String(i + 1).padStart(2, "0")}`,
      amount: String(i + 1),
      type: "debit",
      description: `Transaction ${i + 1}`,
      currency: "MZN",
    }));

    vi.mocked(irisReferenceService.getRecentTransactions).mockResolvedValue({
      ok: true,
      status: 200,
      raw: "",
      data: {
        header: { status: "success" },
        body: transactions,
      },
    });

    const service = new MozCoreBankingService();
    const result = await service.getTransactions("10000448");

    expect(result.ok).toBe(true);
    expect(result.data?.transactions.length).toBe(5);
  });
});

describe("MozCoreBankingService.getStatement", () => {
  it("calls getAccountStatement with the provided date range", async () => {
    vi.mocked(irisReferenceService.getAccountStatement).mockResolvedValue({
      ok: true,
      status: 200,
      raw: "",
      data: {
        header: { status: "success", data: { accountCurrency: "MZN" } },
        body: [
          {
            transactionId: "TXN-1",
            bookingDate: "2026-03-05",
            creditAmount: 100,
            narrative: "Test credit",
            closingBalance: 100,
          },
        ],
      },
    });

    const service = new MozCoreBankingService();
    const result = await service.getStatement("10000448", "2026-03-01", "2026-03-10");

    expect(irisReferenceService.getAccountStatement).toHaveBeenCalledWith("10000448", {
      fromDate: "2026-03-01",
      toDate: "2026-03-10",
    });
    expect(result.ok).toBe(true);
    expect(result.data?.transactions).toHaveLength(1);
    expect(result.data?.transactions[0].reference).toBe("TXN-1");
    expect(result.data?.transactions[0].credit).toBe(100);
    expect(result.data?.currency).toBe("MZN");
  });

  it("returns failure when IRIS statement fails", async () => {
    vi.mocked(irisReferenceService.getAccountStatement).mockResolvedValue({
      ok: false,
      status: 400,
      raw: JSON.stringify({ error: { errorDetails: [{ message: "STATEMENT.ID - MANDATORY INPUT" }] } }),
      data: {
        header: { status: "failed" },
        error: { errorDetails: [{ message: "STATEMENT.ID - MANDATORY INPUT" }] },
      },
    });

    const service = new MozCoreBankingService();
    const result = await service.getStatement("10000448", "2026-03-01", "2026-03-10");

    expect(result.ok).toBe(false);
    expect(result.error).toBe("STATEMENT.ID - MANDATORY INPUT");
  });
});

describe("MozCoreBankingService.getTransactionByReference", () => {
  it("returns the matching recent transaction by reference", async () => {
    vi.mocked(irisReferenceService.getRecentTransactions).mockResolvedValue({
      ok: true,
      status: 200,
      raw: "",
      data: {
        header: { status: "success", data: { accountCurrency: "MZN" } },
        body: [
          {
            transactionId: "OTHER-1",
            bookingDate: "2026-03-05",
            credit: 25,
            description: "Other",
          },
          {
            transactionId: "REF-123",
            bookingDate: "2026-03-06",
            debit: 50,
            description: "Test debit",
            closingBalance: 950,
          },
        ],
      },
    });

    const service = new MozCoreBankingService();
    const result = await service.getTransactionByReference("10000448", "REF-123");

    expect(irisReferenceService.getRecentTransactions).toHaveBeenCalledWith("10000448", 5);
    expect(result.ok).toBe(true);
    expect(result.data).toEqual({
      date: "2026-03-06",
      valueDate: "2026-03-06",
      description: "Test debit",
      debit: 50,
      credit: undefined,
      balance: 950,
      reference: "REF-123",
      narration: "Test debit",
    });
  });

  it("strips commas from IRIS-formatted amounts", async () => {
    vi.mocked(irisReferenceService.getRecentTransactions).mockResolvedValue({
      ok: true,
      status: 200,
      raw: "",
      data: {
        header: { status: "success", data: { accountCurrency: "MZN" } },
        body: [
          {
            transactionId: "REF-123",
            bookingDate: "2026-03-06",
            credit: "2,000.50",
            description: "Transfer in",
            closingBalance: "9,500.75",
          },
        ],
      },
    });

    const service = new MozCoreBankingService();
    const result = await service.getTransactionByReference("10000448", "REF-123");

    expect(result.ok).toBe(true);
    expect(result.data).toEqual({
      date: "2026-03-06",
      valueDate: "2026-03-06",
      description: "Transfer in",
      debit: undefined,
      credit: 2000.5,
      balance: 9500.75,
      reference: "REF-123",
      narration: "Transfer in",
    });
  });

  it("returns not-found when no recent transaction matches the reference", async () => {
    vi.mocked(irisReferenceService.getRecentTransactions).mockResolvedValue({
      ok: true,
      status: 200,
      raw: "",
      data: {
        header: { status: "success" },
        body: [
          {
            transactionId: "OTHER-1",
            bookingDate: "2026-03-05",
            debit: 50,
          },
        ],
      },
    });

    const service = new MozCoreBankingService();
    const result = await service.getTransactionByReference("10000448", "REF-NOT-THERE");

    expect(result.ok).toBe(false);
    expect(result.error).toBe("Transaction not found in IRIS");
  });

  it("returns not-found cleanly when recent transactions fails", async () => {
    vi.mocked(irisReferenceService.getRecentTransactions).mockResolvedValue({
      ok: false,
      status: 400,
      raw: JSON.stringify({ error: { errorDetails: [{ message: "Invalid account" }] } }),
      data: {
        header: { status: "failed" },
        error: { errorDetails: [{ message: "Invalid account" }] },
      },
    });

    const service = new MozCoreBankingService();
    const result = await service.getTransactionByReference("10000448", "REF-MISSING");

    expect(result.ok).toBe(false);
    expect(result.error).toBe("Invalid account");
  });
});
