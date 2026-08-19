import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/forex/route";
import { PATCH, DELETE } from "@/app/api/forex/[currency]/route";

vi.mock("@/lib/middleware/verify-third-party-token", () => ({
  verifyThirdPartyRequest: vi.fn(),
  logThirdPartyAccess: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    exchangeRate: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    thirdPartyAccessLog: {
      create: vi.fn().mockResolvedValue(undefined),
    },
  },
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn(),
}));

import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import { prisma } from "@/lib/db/prisma";
import { checkApprovalRequired } from "@/lib/approval/server-guard";

function makeRequest(url: string, method: string, body?: object) {
  return new NextRequest(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

const mockAuth = {
  authorized: true,
  clientId: "client-1",
  payload: { clientId: "client-1" },
  matchedPermission: { key: "forex:create", requiresApproval: false },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(verifyThirdPartyRequest).mockResolvedValue(mockAuth as any);
});

// ---------------------------------------------------------------------------
// GET /api/forex
// ---------------------------------------------------------------------------
describe("GET /api/forex", () => {
  beforeEach(() => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "forex:read", requiresApproval: false },
    } as any);
  });

  it("returns list of active exchange rates", async () => {
    const mockRates = [
      { id: "1", currency: "EUR", name: "Euro", buying: 900, selling: 920, isActive: true },
      { id: "2", currency: "USD", name: "US Dollar", buying: 800, selling: 830, isActive: true },
    ];
    vi.mocked(prisma.exchangeRate.findMany as any).mockResolvedValue(mockRates);

    const res = await GET(makeRequest("http://localhost/api/forex", "GET"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data).toHaveLength(2);
    expect(prisma.exchangeRate.findMany).toHaveBeenCalledWith({
      where: { isActive: true },
      orderBy: { currency: "asc" },
    });
  });
});

// ---------------------------------------------------------------------------
// POST /api/forex
// ---------------------------------------------------------------------------
describe("POST /api/forex", () => {
  it("returns 400 when required fields are missing", async () => {
    const res = await POST(makeRequest("http://localhost/api/forex", "POST", { name: "Euro" }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Validation failed");
    expect(body.message).toContain("currency");
    expect(body.message).toContain("buying");
    expect(body.message).toContain("selling");
    expect(body.message).toContain("smallNoteBuying");
    expect(body.message).toContain("smallNoteSelling");
  });

  it("creates rate and returns 201", async () => {
    const mockRate = {
      id: "rate-1",
      currency: "EUR",
      name: "Euro",
      buying: 900,
      selling: 920,
      smallNoteBuying: 890,
      smallNoteSelling: 930,
      effectiveDate: new Date("2026-01-01"),
    };
    vi.mocked(prisma.exchangeRate.create as any).mockResolvedValue(mockRate);

    const res = await POST(
      makeRequest("http://localhost/api/forex", "POST", {
        currency: "eur",
        name: "Euro",
        buying: 900,
        selling: 920,
        smallNoteBuying: 890,
        smallNoteSelling: 930,
        effectiveDate: "2026-01-01",
      })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.currency).toBe("EUR");
    expect(body.message).toBe("Exchange rate created successfully");
    expect(prisma.exchangeRate.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          currency: "EUR",
          name: "Euro",
          buying: 900,
          selling: 920,
          smallNoteBuying: 890,
          smallNoteSelling: 930,
          effectiveDate: new Date("2026-01-01"),
        }),
      })
    );
  });

  it("returns 202 when requiresApproval is true", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "forex:create", requiresApproval: true },
    } as any);
    vi.mocked(checkApprovalRequired as any).mockResolvedValue({
      approvalRequired: true,
      approvalRequest: { _id: { toString: () => "appr-1" } },
      message: "Requires approval",
    });

    const res = await POST(
      makeRequest("http://localhost/api/forex", "POST", {
        currency: "GBP",
        name: "British Pound",
        buying: 1000,
        selling: 1050,
        smallNoteBuying: 990,
        smallNoteSelling: 1060,
      })
    );
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.status).toBe("pending_approval");
    expect(body.approvalId).toBe("appr-1");
  });
});

// ---------------------------------------------------------------------------
// PATCH /api/forex/[currency]
// ---------------------------------------------------------------------------
const CURRENCY = "EUR";

function makeCurrencyParams(currency: string = CURRENCY) {
  return { params: Promise.resolve({ currency }) };
}

describe("PATCH /api/forex/[currency]", () => {
  beforeEach(() => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "forex:update", requiresApproval: false },
    } as any);
  });

  it("returns 404 when rate not found", async () => {
    vi.mocked(prisma.exchangeRate.findUnique as any).mockResolvedValue(null);

    const res = await PATCH(
      makeRequest(`http://localhost/api/forex/${CURRENCY}`, "PATCH", { buying: 950 }),
      makeCurrencyParams()
    );
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Not found");
  });

  it("updates rate fields and returns 200", async () => {
    vi.mocked(prisma.exchangeRate.findUnique as any).mockResolvedValue({
      id: "rate-1",
      currency: CURRENCY,
      buying: 900,
      selling: 920,
    });
    vi.mocked(prisma.exchangeRate.update as any).mockResolvedValue({
      id: "rate-1",
      currency: CURRENCY,
      buying: 950,
      selling: 970,
    });

    const res = await PATCH(
      makeRequest(`http://localhost/api/forex/${CURRENCY}`, "PATCH", { buying: 950, selling: 970 }),
      makeCurrencyParams()
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.buying).toBe(950);
    expect(body.data.selling).toBe(970);
    expect(body.message).toBe("Exchange rate updated successfully");
    expect(prisma.exchangeRate.update).toHaveBeenCalledWith({
      where: { currency: CURRENCY },
      data: { buying: 950, selling: 970 },
    });
  });

  it("returns 202 when requiresApproval is true", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "forex:update", requiresApproval: true },
    } as any);
    vi.mocked(prisma.exchangeRate.findUnique as any).mockResolvedValue({
      id: "rate-1",
      currency: CURRENCY,
      buying: 900,
      selling: 920,
    });
    vi.mocked(checkApprovalRequired as any).mockResolvedValue({
      approvalRequired: true,
      approvalRequest: { _id: { toString: () => "appr-2" } },
      message: "Requires approval",
    });

    const res = await PATCH(
      makeRequest(`http://localhost/api/forex/${CURRENCY}`, "PATCH", { buying: 950 }),
      makeCurrencyParams()
    );
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.status).toBe("pending_approval");
  });
});

// ---------------------------------------------------------------------------
// DELETE /api/forex/[currency]
// ---------------------------------------------------------------------------
describe("DELETE /api/forex/[currency]", () => {
  beforeEach(() => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "forex:delete", requiresApproval: false },
    } as any);
  });

  it("returns 404 when rate not found", async () => {
    vi.mocked(prisma.exchangeRate.findUnique as any).mockResolvedValue(null);

    const res = await DELETE(
      makeRequest(`http://localhost/api/forex/${CURRENCY}`, "DELETE"),
      makeCurrencyParams()
    );
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Not found");
  });

  it("soft-deletes rate and returns 200", async () => {
    vi.mocked(prisma.exchangeRate.findUnique as any).mockResolvedValue({
      id: "rate-1",
      currency: CURRENCY,
      isActive: true,
    });
    vi.mocked(prisma.exchangeRate.update as any).mockResolvedValue({
      id: "rate-1",
      currency: CURRENCY,
      isActive: false,
    });

    const res = await DELETE(
      makeRequest(`http://localhost/api/forex/${CURRENCY}`, "DELETE"),
      makeCurrencyParams()
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.message).toBe("Exchange rate deleted successfully");
    expect(prisma.exchangeRate.update).toHaveBeenCalledWith({
      where: { currency: CURRENCY },
      data: { isActive: false },
    });
  });
});
