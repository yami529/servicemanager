import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/admin/third-party/tokens/[tokenId]/route";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    thirdPartyApiKey: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth/middleware", () => ({
  requireAuth: vi.fn(),
}));

import { prisma } from "@/lib/db/prisma";
import { requireAuth } from "@/lib/auth/middleware";

const TOKEN_ID = "token-1";

function makeParams() {
  return { params: Promise.resolve({ tokenId: TOKEN_ID }) };
}

function makeRequest() {
  return new NextRequest(
    `http://localhost/api/admin/third-party/tokens/${TOKEN_ID}`,
    { method: "GET" }
  );
}

const mockAdminUser = { userId: 42, username: "admin" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAuth).mockResolvedValue(mockAdminUser as any);
});

describe("GET /api/admin/third-party/tokens/[tokenId]", () => {
  it("returns 401 when not authenticated", async () => {
    vi.mocked(requireAuth).mockResolvedValue(null as any);

    const res = await GET(makeRequest(), makeParams());
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Unauthorized");
  });

  it("returns 404 when token not found", async () => {
    vi.mocked(prisma.thirdPartyApiKey.findUnique).mockResolvedValue(null as any);

    const res = await GET(makeRequest(), makeParams());
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe("Token not found");
  });

  it("returns token details with days until expiry", async () => {
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + 45);

    const mockToken = {
      id: TOKEN_ID,
      keyPrefix: "abc...",
      name: "Production Token",
      status: "ACTIVE",
      permissions: [{ key: "users:read", requiresApproval: false }],
      expiresAt: futureDate,
      lastUsedAt: new Date(),
      usageCount: 100,
      createdAt: new Date("2026-01-01"),
      client: {
        id: "client-1",
        name: "Test Client",
      },
    };

    vi.mocked(prisma.thirdPartyApiKey.findUnique).mockResolvedValue(
      mockToken as any
    );

    const res = await GET(makeRequest(), makeParams());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(TOKEN_ID);
    expect(body.data.name).toBe("Production Token");
    expect(body.data.daysUntilExpiry).toBe(45);
    expect(body.data.client.name).toBe("Test Client");
  });

  it("returns token details with null daysUntilExpiry when no expiry", async () => {
    const mockToken = {
      id: TOKEN_ID,
      keyPrefix: "abc...",
      name: "Never Expires",
      status: "ACTIVE",
      permissions: [],
      expiresAt: null,
      lastUsedAt: null,
      usageCount: 0,
      createdAt: new Date(),
      client: { id: "client-1", name: "Test Client" },
    };

    vi.mocked(prisma.thirdPartyApiKey.findUnique).mockResolvedValue(
      mockToken as any
    );

    const res = await GET(makeRequest(), makeParams());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.daysUntilExpiry).toBeNull();
  });
});
