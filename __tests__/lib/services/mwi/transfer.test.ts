import { describe, it, expect, vi, beforeEach } from "vitest";
import { mwiTransferFunds } from "@/lib/services/mwi/transfer";
import type { TransferRequest } from "@/lib/services/core-banking";

const { mockPost } = vi.hoisted(() => {
  const mp = vi.fn();
  return { mockPost: mp };
});

vi.mock("@/lib/services/shared/esb-client", () => {
  function ESBClient() {
    return { post: mockPost } as any;
  }
  return { ESBClient };
});

const baseRequest: TransferRequest = {
  fromAccount: "1520000114607",
  toAccount: "1010100011599",
  amount: "100",
  currency: "MWK",
  reference: "TFR-TEST-001",
  description: "Test transfer",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("mwiTransferFunds", () => {
  it("calls the TransactionProcessor endpoint", async () => {
    mockPost.mockResolvedValue({
      ok: true,
      data: { header: { id: "FT24226ABCD", status: "success", uniqueIdentifier: "UI123" } },
    });

    await mwiTransferFunds(baseRequest);

    const [endpoint, payload] = mockPost.mock.calls[0];
    expect(endpoint).toBe("/TransactionProcessor/api/v1.0.0/party/transfers");
  });

  it("sends the correct body structure per T24 sample", async () => {
    mockPost.mockResolvedValue({
      ok: true,
      data: { header: { id: "FT24226ABCD", status: "success" } },
    });

    await mwiTransferFunds(baseRequest);

    const [, payload] = mockPost.mock.calls[0];
    expect(payload.header).toEqual({});
    expect(payload.body.debitAccountNumber).toBe("1520000114607");
    expect(payload.body.creditAccountNumber).toBe("1010100011599");
    expect(payload.body.debitAmount).toBe(100);
    expect(payload.body.debitCurrency).toBe("MWK");
    expect(payload.body.transactionType).toBe("AC40");
    expect(payload.body.description).toBe("Test transfer");
    expect(payload.body.commissionCode).toBe("DEBIT PLUS CHARGES");
    expect(payload.body.debitReference).toBeDefined();
    expect(payload.body.creditReference).toBeDefined();
    expect(payload.body.externalReference1).toBeDefined();
  });

  it("returns success with references on success", async () => {
    mockPost.mockResolvedValue({
      ok: true,
      data: { header: { id: "FT24226ABCD", status: "success", uniqueIdentifier: "UI123" } },
    });

    const result = await mwiTransferFunds(baseRequest);
    expect(result.success).toBe(true);
    expect(result.coreReference).toBe("FT24226ABCD");
    expect(result.externalReference).toBe("UI123");
    expect(result.message).toBe("Transfer initiated successfully");
  });

  it("returns failure on API error", async () => {
    mockPost.mockResolvedValue({
      ok: false,
      status: 400,
      raw: '{"error":{"code":"E-101","message":"Insufficient funds"}}',
      data: { error: { code: "E-101", message: "Insufficient funds" } },
    });

    const result = await mwiTransferFunds(baseRequest);
    expect(result.success).toBe(false);
    expect(result.message).toContain("Insufficient funds");
  });

  it("returns failure on business error in response", async () => {
    mockPost.mockResolvedValue({
      ok: true,
      data: {
        header: { status: "failed", transactionStatus: "Error" },
        error: {
          type: "BUSINESS",
          errorDetails: [{ code: "E-143181", message: "Record not upto date" }],
        },
      },
    });

    const result = await mwiTransferFunds(baseRequest);
    expect(result.success).toBe(false);
  });

  it("includes commissionType EDTFTFDH for internal transfers", async () => {
    mockPost.mockResolvedValue({
      ok: true,
      data: { header: { id: "FT1", status: "success" } },
    });

    await mwiTransferFunds({ ...baseRequest, transferType: undefined });
    const [, payload] = mockPost.mock.calls[0];
    expect(payload.body.commissionType).toBe("EDTFTFDH");
  });

  it("generates a reference when none provided", async () => {
    mockPost.mockResolvedValue({
      ok: true,
      data: { header: { id: "FT1", status: "success" } },
    });

    await mwiTransferFunds({ ...baseRequest, reference: "" });
    const [, payload] = mockPost.mock.calls[0];
    expect(payload.body.debitReference).toMatch(/^TFR\d+/);
  });

  it("handles network errors", async () => {
    mockPost.mockRejectedValue(new Error("ECONNREFUSED"));

    const result = await mwiTransferFunds(baseRequest);
    expect(result.success).toBe(false);
    expect(result.message).toContain("ECONNREFUSED");
  });

  it("uses supplied transactionType when provided", async () => {
    mockPost.mockResolvedValue({
      ok: true,
      data: { header: { id: "FT1", status: "success" } },
    });

    await mwiTransferFunds({ ...baseRequest, transactionType: "ACN2" });
    const [, payload] = mockPost.mock.calls[0];
    expect(payload.body.transactionType).toBe("ACN2");
  });

  it("uses supplied commissionType when provided", async () => {
    mockPost.mockResolvedValue({
      ok: true,
      data: { header: { id: "FT1", status: "success" } },
    });

    await mwiTransferFunds({ ...baseRequest, commissionType: "NCHECOMM" });
    const [, payload] = mockPost.mock.calls[0];
    expect(payload.body.commissionType).toBe("NCHECOMM");
  });

  it("falls back to defaults when T24 config not supplied", async () => {
    mockPost.mockResolvedValue({
      ok: true,
      data: { header: { id: "FT1", status: "success" } },
    });

    await mwiTransferFunds({ ...baseRequest });
    const [, payload] = mockPost.mock.calls[0];
    expect(payload.body.transactionType).toBe("AC40");
    expect(payload.body.commissionCode).toBe("DEBIT PLUS CHARGES");
    expect(payload.body.commissionType).toBe("EDTFTFDH");
  });
});
