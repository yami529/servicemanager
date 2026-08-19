import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/admin/third-party/clients/route";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    thirdPartyClient: {
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth/middleware", () => ({
  requireAuth: vi.fn(),
}));

import { prisma } from "@/lib/db/prisma";
import { requireAuth } from "@/lib/auth/middleware";

const mockAdminUser = { userId: 42, username: "admin" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAuth).mockResolvedValue(mockAdminUser as any);
});

function makeRequest(method: string, body?: object) {
  return new NextRequest("http://localhost/api/admin/third-party/clients", {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

// ---------------------------------------------------------------------------
// GET
// ---------------------------------------------------------------------------
describe("GET /api/admin/third-party/clients", () => {
  it("returns 401 when not authenticated", async () => {
    vi.mocked(requireAuth).mockResolvedValue(null as any);

    const res = await GET(makeRequest("GET"));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Unauthorized");
  });

  it("returns paginated client list", async () => {
    const mockClients = [
      {
        id: "client-1",
        name: "External System",
        contactEmail: "sys@example.com",
        isActive: true,
        createdAt: new Date("2026-01-01"),
        _count: { apiKeys: 2, accessLogs: 100 },
      },
    ];

    vi.mocked(prisma.thirdPartyClient.findMany).mockResolvedValue(
      mockClients as any
    );
    vi.mocked(prisma.thirdPartyClient.count).mockResolvedValue(1);

    const res = await GET(makeRequest("GET"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data).toHaveLength(1);
    expect(body.pagination.total).toBe(1);
    expect(body.pagination.totalPages).toBe(1);
  });

  it("supports search filtering", async () => {
    vi.mocked(prisma.thirdPartyClient.findMany).mockResolvedValue([] as any);
    vi.mocked(prisma.thirdPartyClient.count).mockResolvedValue(0);

    const req = new NextRequest(
      "http://localhost/api/admin/third-party/clients?search=external&page=1&pageSize=10"
    );
    const res = await GET(req);
    expect(res.status).toBe(200);

    expect(prisma.thirdPartyClient.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: expect.arrayContaining([
            expect.objectContaining({
              name: expect.objectContaining({ contains: "external" }),
            }),
          ]),
        }),
        skip: 0,
        take: 10,
      })
    );
  });

  it("handles missing tables gracefully", async () => {
    vi.mocked(prisma.thirdPartyClient.findMany).mockRejectedValue({
      code: "P2021",
      message: "table does not exist",
    } as any);

    const res = await GET(makeRequest("GET"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data).toEqual([]);
    expect(body.message).toContain("migrate");
  });
});

// ---------------------------------------------------------------------------
// POST
// ---------------------------------------------------------------------------
describe("POST /api/admin/third-party/clients", () => {
  it("returns 401 when not authenticated", async () => {
    vi.mocked(requireAuth).mockResolvedValue(null as any);

    const res = await POST(makeRequest("POST", { name: "Test" }));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Unauthorized");
  });

  it("creates client with admin user ID", async () => {
    const mockClient = {
      id: "client-1",
      name: "New Client",
      description: "A test client",
      contactName: "John",
      contactEmail: "john@example.com",
      contactPhone: "+265999000111",
      allowedIps: ["192.168.1.0/24"],
      rateLimitPerMinute: 120,
      rateLimitPerHour: 5000,
      createdBy: 42,
    };

    vi.mocked(prisma.thirdPartyClient.create).mockResolvedValue(
      mockClient as any
    );

    const res = await POST(
      makeRequest("POST", {
        name: "New Client",
        description: "A test client",
        contactName: "John",
        contactEmail: "john@example.com",
        contactPhone: "+265999000111",
        allowedIps: ["192.168.1.0/24"],
        rateLimitPerMinute: 120,
        rateLimitPerHour: 5000,
      })
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.name).toBe("New Client");

    expect(prisma.thirdPartyClient.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "New Client",
          createdBy: 42,
          allowedIps: ["192.168.1.0/24"],
          rateLimitPerMinute: 120,
          rateLimitPerHour: 5000,
        }),
      })
    );
  });
});
