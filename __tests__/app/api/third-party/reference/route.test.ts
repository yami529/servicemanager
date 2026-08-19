import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { GET as GET_REFERENCE } from "@/app/api/third-party/reference/route";
import { GET as GET_EXPORT } from "@/app/api/third-party/reference/export/route";

vi.mock("@/lib/middleware/verify-third-party-token", () => ({
  verifyThirdPartyRequest: vi.fn(),
}));

import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";

function makeRequest() {
  return new NextRequest("http://localhost/api/third-party/reference", {
    method: "GET",
    headers: { Authorization: "Bearer test-token" },
  });
}

function makeExportRequest() {
  return new NextRequest(
    "http://localhost/api/third-party/reference/export",
    {
      method: "GET",
      headers: { Authorization: "Bearer test-token" },
    }
  );
}

const mockAuthBase = {
  authorized: true,
  clientId: "client-1",
  payload: {
    clientId: "client-1",
    clientName: "Test Client",
    permissions: [] as { key: string; requiresApproval: boolean }[],
  },
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/third-party/reference", () => {
  it("returns 401 when auth fails", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      authorized: false,
      response: new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
      }) as any,
    } as any);

    const res = await GET_REFERENCE(makeRequest());
    expect(res.status).toBe(401);
  });

  it("returns all endpoints for wildcard *:* permission", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuthBase,
      payload: {
        ...mockAuthBase.payload,
        permissions: [{ key: "*:*", requiresApproval: false }],
      },
    } as any);

    const res = await GET_REFERENCE(makeRequest());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.clientId).toBe("client-1");
    expect(body.data.clientName).toBe("Test Client");
    expect(body.data.endpoints).toHaveLength(21);
  });

  it("returns only permitted endpoints for specific permissions", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuthBase,
      payload: {
        ...mockAuthBase.payload,
        permissions: [
          { key: "users:create", requiresApproval: false },
          { key: "users:read", requiresApproval: false },
        ],
      },
    } as any);

    const res = await GET_REFERENCE(makeRequest());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.endpoints).toHaveLength(2);
    expect(body.data.endpoints.map((e: any) => e.permission)).toEqual([
      "users:create",
      "users:read",
    ]);
  });

  it("returns empty endpoints when no permissions match", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuthBase,
      payload: {
        ...mockAuthBase.payload,
        permissions: [{ key: "unknown:permission", requiresApproval: false }],
      },
    } as any);

    const res = await GET_REFERENCE(makeRequest());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.endpoints).toHaveLength(0);
  });
});

describe("GET /api/third-party/reference/export", () => {
  it("returns 401 when auth fails", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      authorized: false,
      response: new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
      }) as any,
    } as any);

    const res = await GET_EXPORT(makeExportRequest());
    expect(res.status).toBe(401);
  });

  it("returns a Postman collection with Content-Disposition header", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuthBase,
      payload: {
        ...mockAuthBase.payload,
        permissions: [{ key: "users:read", requiresApproval: false }],
      },
    } as any);

    const res = await GET_EXPORT(makeExportRequest());
    expect(res.status).toBe(200);

    const contentDisposition = res.headers.get("Content-Disposition");
    expect(contentDisposition).toBe(
      'attachment; filename="Test Client-collection.postman_collection.json"'
    );

    const body = await res.json();
    expect(body.info.name).toBe("Test Client");
    expect(body.info.schema).toBe(
      "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
    );
    expect(body.item).toHaveLength(1);
    expect(body.item[0].name).toBe("GET /api/users/{customerNumber}");
  });

  it("filters exported collection by permissions", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuthBase,
      payload: {
        ...mockAuthBase.payload,
        permissions: [
          { key: "forex:read", requiresApproval: false },
          { key: "forex:create", requiresApproval: false },
        ],
      },
    } as any);

    const res = await GET_EXPORT(makeExportRequest());
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.item).toHaveLength(2);
    expect(body.item.map((i: any) => i.request.method)).toEqual([
      "GET",
      "POST",
    ]);
  });
});
