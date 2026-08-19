import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/admin/third-party/clients/[id]/route";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    thirdPartyClient: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth/middleware", () => ({
  requireAuth: vi.fn(),
}));

import { prisma } from "@/lib/db/prisma";
import { requireAuth } from "@/lib/auth/middleware";

const CLIENT_ID = "client-1";

function makeParams() {
  return { params: Promise.resolve({ id: CLIENT_ID }) };
}

function makeRequest() {
  return new NextRequest(
    `http://localhost/api/admin/third-party/clients/${CLIENT_ID}`,
    { method: "GET" }
  );
}

const mockAdminUser = { userId: 42, username: "admin" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAuth).mockResolvedValue(mockAdminUser as any);
});

describe("GET /api/admin/third-party/clients/[id]", () => {
  it("returns 401 when not authenticated", async () => {
    vi.mocked(requireAuth).mockResolvedValue(null as any);

    const res = await GET(makeRequest(), makeParams());
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Unauthorized");
  });

  it("returns 404 when client not found", async () => {
    vi.mocked(prisma.thirdPartyClient.findUnique).mockResolvedValue(null as any);

    const res = await GET(makeRequest(), makeParams());
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe("Client not found");
  });

  it("returns client details with counts", async () => {
    const mockClient = {
      id: CLIENT_ID,
      name: "Test Client",
      description: "A test client",
      contactEmail: "test@example.com",
      isActive: true,
      allowedIps: ["192.168.1.0/24"],
      rateLimitPerMinute: 60,
      rateLimitPerHour: 1000,
      createdAt: new Date("2026-01-01"),
      _count: { apiKeys: 3, accessLogs: 150 },
    };

    vi.mocked(prisma.thirdPartyClient.findUnique).mockResolvedValue(
      mockClient as any
    );

    const res = await GET(makeRequest(), makeParams());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(CLIENT_ID);
    expect(body.data.name).toBe("Test Client");
    expect(body.data._count.apiKeys).toBe(3);
  });
});
