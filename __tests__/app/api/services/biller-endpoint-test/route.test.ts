import { describe, it, expect, vi, beforeEach } from "vitest";
import { POST } from "@/app/api/services/biller-endpoint-test/route";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    billerEndpoint: {
      findUnique: vi.fn(),
    },
    biller: {
      findUnique: vi.fn(),
    },
    mobileUserAccount: {
      findFirst: vi.fn(),
    },
  },
}));

vi.mock("@/lib/services/billers/esb-client", () => {
  const mockClient = {
    getBiller: vi.fn(),
    postBiller: vi.fn(),
    postXml: vi.fn(),
  };
  return {
    ESBBillerClient: vi.fn(function () {
      return mockClient;
    }),
    __mockClient: mockClient,
  };
});

vi.mock("@/lib/services/billers/fund-reservation", () => ({
  reserveBillerFunds: vi.fn(),
  releaseBillerFunds: vi.fn(),
  resolveBillerSuspenseAccount: vi.fn(),
}));

vi.mock("@/lib/services/response-normalization", () => ({
  parseRawResponse: vi.fn((raw: string, data: any, parserType: string) => data ?? raw),
  applyResponseMapping: vi.fn((parsed: any, mapping: any) => parsed),
  getSuccessCheckConfig: vi.fn(() => ({
    successPath: "status",
    successValues: ["SUCCESS"],
    errorMessagePath: "message",
  })),
  evaluateSuccessCheck: vi.fn((parsed: any, successPath: string, successValues: string[]) => ({
    ok: parsed?.[successPath] != null && successValues.includes(String(parsed[successPath])),
    statusValue: parsed?.[successPath],
  })),
  suggestResponseMappingCorrections: vi.fn(() => [
    { key: "message", oldPath: "msg", suggestedPath: "message", resolved: false, suggestedValue: "Paid", confidence: "tree-search" },
  ]),
  suggestSuccessCheckConfig: vi.fn((parsed: any, parserType: string, currentSuccessCheck: any) => {
    const configuredPath = currentSuccessCheck?.successPath ?? null;
    const configuredValues = currentSuccessCheck?.successValues ?? [];
    const actualValue = configuredPath ? (parsed?.[configuredPath] ?? undefined) : undefined;
    const ok = actualValue !== undefined && configuredValues.includes(String(actualValue));
    if (ok) {
      return {
        isCorrect: true,
        configuredPath,
        configuredValues,
        actualValue,
        reason: `Configured path "${configuredPath}" returned "${actualValue}"`,
        suggestion: null,
      };
    }
    return {
      isCorrect: false,
      configuredPath,
      configuredValues,
      actualValue,
      reason: configuredPath ? `Configured path "${configuredPath}" did not match.` : "No success path configured.",
      suggestion: {
        successPath: "status",
        successValues: ["SUCCESS", "OK"],
        errorMessagePath: "message",
        confidence: "high",
      },
    };
  }),
}));

vi.mock("@/lib/auth/middleware", () => ({
  requireAuth: vi.fn(),
}));

import { prisma } from "@/lib/db/prisma";
import { ESBBillerClient } from "@/lib/services/billers/esb-client";
import { requireAuth } from "@/lib/auth/middleware";
import {
  reserveBillerFunds,
  releaseBillerFunds,
  resolveBillerSuspenseAccount,
} from "@/lib/services/billers/fund-reservation";

const { __mockClient: mockClient } = await import("@/lib/services/billers/esb-client") as any;

const mockAdminUser = { userId: 1, username: "admin", context: "ADMIN" };

function makeRequest(body: object) {
  return new NextRequest("http://localhost/api/services/biller-endpoint-test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const baseEndpoint = {
  id: "ep-1",
  billerId: "biller-1",
  name: "Test Endpoint",
  endpointType: "PAYMENT",
  method: "POST",
  path: "/pay/{accountNumber}",
  contentType: null,
  bodyTemplate: null,
  queryParams: null,
  responseParserType: "JSON",
  responseMapping: { status: "status", message: "message" },
  reserveAmount: false,
  isActive: true,
  biller: {
    id: "biller-1",
    slug: "test-biller",
    baseUrl: "https://api.test",
    username: "user",
    password: "pass",
    suspenseAccount: "SUSPENSE-123",
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAuth).mockResolvedValue(mockAdminUser as any);
});

describe("POST /api/services/biller-endpoint-test", () => {
  it("returns 401 when not authenticated", async () => {
    vi.mocked(requireAuth).mockResolvedValue(null as any);
    const res = await POST(makeRequest({ endpointId: "ep-1", params: {} }));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Unauthorized");
  });

  it("returns 403 when authenticated as non-admin", async () => {
    vi.mocked(requireAuth).mockResolvedValue({ userId: 2, username: "mobile", context: "MOBILE_BANKING" } as any);
    const res = await POST(makeRequest({ endpointId: "ep-1", params: {} }));
    expect(res.status).toBe(403);
  });

  it("returns 400 when endpointId is missing", async () => {
    const res = await POST(makeRequest({ params: {} }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  it("returns 404 when endpoint is not found", async () => {
    vi.mocked(prisma.billerEndpoint.findUnique as any).mockResolvedValue(null);
    const res = await POST(makeRequest({ endpointId: "ep-missing", params: {} }));
    expect(res.status).toBe(404);
  });

  it("does not return mapping suggestions when the HTTP call fails", async () => {
    vi.mocked(prisma.billerEndpoint.findUnique as any).mockResolvedValue(baseEndpoint);
    mockClient.postBiller.mockResolvedValue({
      ok: false,
      status: 404,
      raw: "<html>Not found</html>",
      data: undefined,
      error: "HTTP 404",
    });

    const res = await POST(makeRequest({ endpointId: "ep-1", params: { accountNumber: "123" } }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.suggestions.responseMapping).toHaveLength(0);
    expect(body.verdict.successCheck.suggestion).toBeNull();
    expect(body.verdict.successCheck.isCorrect).toBe(false);
  });

  it("executes the endpoint without reservation when reserveAmount is false", async () => {
    vi.mocked(prisma.billerEndpoint.findUnique as any).mockResolvedValue(baseEndpoint);
    mockClient.postBiller.mockResolvedValue({ ok: true, raw: '{"status":"SUCCESS"}', data: { status: "SUCCESS" } });

    const res = await POST(makeRequest({ endpointId: "ep-1", params: { accountNumber: "123" } }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.suggestions.responseMapping).toBeDefined();
    expect(body.suggestions.responseMapping.length).toBeGreaterThan(0);
    expect(body.verdict.successCheck.isCorrect).toBe(true);
    expect(body.verdict.successCheck.configuredPath).toBe("status");
    expect(reserveBillerFunds).not.toHaveBeenCalled();
  });

  it("returns 400 when reserveAmount is true but debit account is missing", async () => {
    vi.mocked(prisma.billerEndpoint.findUnique as any).mockResolvedValue({
      ...baseEndpoint,
      reserveAmount: true,
    });

    const res = await POST(makeRequest({ endpointId: "ep-1", params: { amount: "100" } }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toMatch(/debit account/i);
  });

  it("returns 400 when reserveAmount is true but amount is missing", async () => {
    vi.mocked(prisma.billerEndpoint.findUnique as any).mockResolvedValue({
      ...baseEndpoint,
      reserveAmount: true,
    });

    const res = await POST(makeRequest({ endpointId: "ep-1", params: { debitAccount: "1000243961" } }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toMatch(/amount/i);
  });

  it("returns error and skips API call when reservation fails", async () => {
    vi.mocked(prisma.billerEndpoint.findUnique as any).mockResolvedValue({
      ...baseEndpoint,
      reserveAmount: true,
    });
    vi.mocked(resolveBillerSuspenseAccount).mockResolvedValue("SUSPENSE-123");
    vi.mocked(reserveBillerFunds).mockResolvedValue({
      success: false,
      error: "Insufficient funds",
      isWalletSource: false,
    });

    const res = await POST(makeRequest({
      endpointId: "ep-1",
      params: { debitAccount: "1000243961", amount: "1000" },
    }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Insufficient funds");
    expect(body.meta.reserveStatus).toBe("FAILED");
  });

  it("reserves funds, executes API, and releases funds when reserveAmount is true", async () => {
    vi.mocked(prisma.billerEndpoint.findUnique as any).mockResolvedValue({
      ...baseEndpoint,
      reserveAmount: true,
      path: "/pay",
      bodyTemplate: '{"debitAccount":"{debitAccount}","amount":"{amount}"}',
    });
    vi.mocked(resolveBillerSuspenseAccount).mockResolvedValue("SUSPENSE-123");
    vi.mocked(reserveBillerFunds).mockResolvedValue({
      success: true,
      reference: "HOLD-1",
      isWalletSource: false,
      sourceAccountRecord: { accountNumber: "1000243961" } as any,
    });
    vi.mocked(releaseBillerFunds).mockResolvedValue({ success: true, reference: "REL-1" });

    mockClient.postBiller.mockResolvedValue({
      ok: true,
      raw: '{"status":"SUCCESS","message":"Paid"}',
      data: { status: "SUCCESS", message: "Paid" },
    });

    const res = await POST(makeRequest({
      endpointId: "ep-1",
      params: { debitAccount: "1000243961", amount: "1000" },
    }));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.meta.reserveStatus).toBe("HELD");
    expect(body.meta.reserveReference).toBe("HOLD-1");

    expect(reserveBillerFunds).toHaveBeenCalledWith(expect.objectContaining({
      sourceAccountNumber: "1000243961",
      amount: 1000,
      suspenseAccount: "SUSPENSE-123",
    }));

    // API should have been called with suspense account as debit account
    expect(mockClient.postBiller).toHaveBeenCalled();
    const callArgs = mockClient.postBiller.mock.calls[0];
    expect(callArgs[0]).toBe("/pay");
    expect(callArgs[1]).toMatchObject({ debitAccount: "SUSPENSE-123" });

    // Wait for finally block release
    await new Promise((r) => setTimeout(r, 10));
    expect(releaseBillerFunds).toHaveBeenCalledWith(expect.objectContaining({
      sourceAccountNumber: "1000243961",
      amount: 1000,
      reference: "HOLD-1",
      suspenseAccount: "SUSPENSE-123",
    }));
  });
});
