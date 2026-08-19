import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/admin/third-party/clients/[id]/tokens/route";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    thirdPartyApiKey: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth/third-party-jwt", () => ({
  generateThirdPartyToken: vi.fn(),
}));

vi.mock("@/lib/auth/middleware", () => ({
  requireAuth: vi.fn(),
}));

import { prisma } from "@/lib/db/prisma";
import { generateThirdPartyToken } from "@/lib/auth/third-party-jwt";
import { requireAuth } from "@/lib/auth/middleware";

const CLIENT_ID = "client-1";

function makeParams() {
  return { params: Promise.resolve({ id: CLIENT_ID }) };
}

function makeRequest(method: string, body?: object) {
  return new NextRequest(
    `http://localhost/api/admin/third-party/clients/${CLIENT_ID}/tokens`,
    {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    }
  );
}

const mockAdminUser = { userId: 42, username: "admin" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAuth).mockResolvedValue(mockAdminUser as any);
});

// ---------------------------------------------------------------------------
// GET
// ---------------------------------------------------------------------------
describe("GET /api/admin/third-party/clients/[id]/tokens", () => {
  it("returns 401 when not authenticated", async () => {
    vi.mocked(requireAuth).mockResolvedValue(null as any);

    const res = await GET(makeRequest("GET"), makeParams());
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Unauthorized");
  });

  it("returns tokens with expiry summary", async () => {
    const now = new Date();
    const mockTokens = [
      {
        id: "token-1",
        keyPrefix: "abc...",
        name: "Production",
        status: "ACTIVE",
        permissions: [{ key: "users:read", requiresApproval: false }],
        expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
        lastUsedAt: now,
        usageCount: 42,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "token-2",
        keyPrefix: "def...",
        name: "Revoked",
        status: "REVOKED",
        permissions: [],
        expiresAt: null,
        lastUsedAt: null,
        usageCount: 0,
        createdAt: now,
        updatedAt: now,
      },
    ];

    vi.mocked(prisma.thirdPartyApiKey.findMany).mockResolvedValue(
      mockTokens as any
    );

    const res = await GET(makeRequest("GET"), makeParams());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.tokens).toHaveLength(2);
    expect(body.data.tokens[0].daysUntilExpiry).toBe(30);
    expect(body.data.summary.total).toBe(2);
    expect(body.data.summary.active).toBe(1);
    expect(body.data.summary.revoked).toBe(1);
  });

  it("handles missing tables gracefully", async () => {
    vi.mocked(prisma.thirdPartyApiKey.findMany).mockRejectedValue({
      code: "P2021",
      message: "table does not exist",
    } as any);

    const res = await GET(makeRequest("GET"), makeParams());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Database tables not created");
  });
});

// ---------------------------------------------------------------------------
// POST
// ---------------------------------------------------------------------------
describe("POST /api/admin/third-party/clients/[id]/tokens", () => {
  it("returns 401 when not authenticated", async () => {
    vi.mocked(requireAuth).mockResolvedValue(null as any);

    const res = await POST(makeRequest("POST", {}), makeParams());
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Unauthorized");
  });

  it("generates token with structured permissions from body", async () => {
    const customPerms = [
      { key: "users:create", requiresApproval: true },
      { key: "forex:read", requiresApproval: false },
    ];

    vi.mocked(generateThirdPartyToken).mockResolvedValue({
      token: "secret-jwt-token",
      tokenId: "token-1",
      expiresAt: new Date("2027-01-01"),
    });

    const res = await POST(
      makeRequest("POST", {
        name: "Custom Key",
        description: "For testing",
        expiresIn: "90d",
        permissions: customPerms,
      }),
      makeParams()
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.token).toBe("secret-jwt-token");
    expect(body.data.expiresInDays).toBeGreaterThan(0);

    expect(generateThirdPartyToken).toHaveBeenCalledWith(
      expect.objectContaining({
        clientId: CLIENT_ID,
        name: "Custom Key",
        description: "For testing",
        expiresIn: "90d",
        permissions: customPerms,
        createdBy: 42,
      })
    );
  });

  it("uses structured default permissions when body.permissions is missing", async () => {
    vi.mocked(generateThirdPartyToken).mockResolvedValue({
      token: "secret-jwt-token",
      tokenId: "token-1",
      expiresAt: new Date("2027-01-01"),
    });

    const res = await POST(
      makeRequest("POST", { name: "Default Key" }),
      makeParams()
    );

    expect(res.status).toBe(201);

    expect(generateThirdPartyToken).toHaveBeenCalledWith(
      expect.objectContaining({
        permissions: [
          { key: "registrations:read", requiresApproval: false },
          { key: "registrations:create", requiresApproval: false },
        ],
      })
    );
  });

  it("handles missing tables gracefully", async () => {
    vi.mocked(generateThirdPartyToken).mockRejectedValue({
      code: "P2021",
      message: "table does not exist",
    });

    const res = await POST(
      makeRequest("POST", { name: "Test" }),
      makeParams()
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Database tables not created");
  });
});
