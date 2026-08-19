import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET, PATCH, DELETE } from "@/app/api/users/[customerNumber]/route";
import { NextRequest } from "next/server";

vi.mock("@/lib/middleware/verify-third-party-token", () => ({
  verifyThirdPartyRequest: vi.fn(),
  logThirdPartyAccess: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUser: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    mobileUserProfile: {
      upsert: vi.fn(),
      findUnique: vi.fn(),
    },
    mobileDevice: {
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn().mockImplementation(async (fn: any) => {
      const tx = {
        mobileDevice: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
        mobileUser: { update: vi.fn().mockResolvedValue({}) },
      };
      return fn(tx);
    }),
  },
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn(),
}));

import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import { prisma } from "@/lib/db/prisma";
import { checkApprovalRequired } from "@/lib/approval/server-guard";

const CUSTOMER_NUMBER = "C001";

function makeRequest(method: string, body?: object) {
  return new NextRequest(
    `http://localhost/api/users/${CUSTOMER_NUMBER}`,
    {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    }
  );
}

const routeParams = { params: Promise.resolve({ customerNumber: CUSTOMER_NUMBER }) };

const mockAuth = {
  authorized: true,
  clientId: "client-1",
  payload: { clientId: "client-1" },
  matchedPermission: { key: "users:read", requiresApproval: false },
};

const mockUser = {
  id: 1,
  customerNumber: CUSTOMER_NUMBER,
  username: "testuser",
  phoneNumber: "+265999000111",
  context: "MOBILE_BANKING",
  isActive: true,
  isBlocked: false,
  blockReason: null,
  isDeregistered: false,
  deregisteredAt: null,
  createdAt: new Date("2024-01-01"),
  updatedAt: new Date("2024-01-01"),
  profile: {
    firstName: "John",
    lastName: "Doe",
    email: "john@example.com",
    secondaryPhone: "+265999000222",
  },
  accounts: [
    {
      id: 1,
      accountNumber: "1234567890",
      accountName: "John Doe",
      isActive: true,
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(verifyThirdPartyRequest).mockResolvedValue(mockAuth as any);
});

// ---------------------------------------------------------------------------
// GET
// ---------------------------------------------------------------------------
describe("GET /api/users/[customerNumber]", () => {
  it("returns 401 when unauthorized", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      authorized: false,
      response: new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
      }) as any,
    } as any);

    const res = await GET(makeRequest("GET"), routeParams);
    expect(res.status).toBe(401);
  });

  it("returns 404 when user not found", async () => {
    vi.mocked(prisma.mobileUser.findFirst as any).mockResolvedValue(null);

    const res = await GET(makeRequest("GET"), routeParams);
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Not found");
  });

  it("returns 404 when user is WALLET context (findFirst returns null due to filter)", async () => {
    // The query excludes WALLET — simulate by having findFirst return null
    vi.mocked(prisma.mobileUser.findFirst as any).mockResolvedValue(null);

    const res = await GET(makeRequest("GET"), routeParams);
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  it("returns 200 with correct user data shape", async () => {
    vi.mocked(prisma.mobileUser.findFirst as any).mockResolvedValue(mockUser);

    const res = await GET(makeRequest("GET"), routeParams);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(1);
    expect(body.data.customerNumber).toBe(CUSTOMER_NUMBER);
    expect(body.data.username).toBe("testuser");
    expect(body.data.phoneNumber).toBe("+265999000111");
    expect(body.data.context).toBe("MOBILE_BANKING");
    expect(body.data.isActive).toBe(true);
    expect(body.data.isBlocked).toBe(false);
    expect(body.data.isDeregistered).toBe(false);
    expect(body.data.profile.firstName).toBe("John");
    expect(body.data.profile.lastName).toBe("Doe");
    expect(body.data.profile.email).toBe("john@example.com");
    expect(body.data.profile.secondaryPhone).toBe("+265999000222");
    expect(Array.isArray(body.data.accounts)).toBe(true);
    expect(body.data.accounts).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// PATCH
// ---------------------------------------------------------------------------
describe("PATCH /api/users/[customerNumber]", () => {
  beforeEach(() => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "users:update", requiresApproval: false },
    } as any);
  });

  it("returns 401 when unauthorized", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      authorized: false,
      response: new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
      }) as any,
    } as any);

    const res = await PATCH(makeRequest("PATCH", { firstName: "Jane" }), routeParams);
    expect(res.status).toBe(401);
  });

  it("returns 404 when user not found", async () => {
    vi.mocked(prisma.mobileUser.findFirst as any).mockResolvedValue(null);

    const res = await PATCH(makeRequest("PATCH", { firstName: "Jane" }), routeParams);
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Not found");
  });

  it("returns 202 when requiresApproval", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "users:update", requiresApproval: true },
    } as any);
    vi.mocked(prisma.mobileUser.findFirst as any).mockResolvedValue(mockUser);
    vi.mocked(checkApprovalRequired as any).mockResolvedValue({
      approvalRequired: true,
      approvalRequest: { _id: { toString: () => "appr-patch-1" } },
      message: "Requires approval",
    });

    const res = await PATCH(makeRequest("PATCH", { firstName: "Jane" }), routeParams);
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.status).toBe("pending_approval");
    expect(body.approvalId).toBe("appr-patch-1");
    expect(body.message).toBe("Operation submitted for approval");
  });

  it("returns 200 with updated user on success", async () => {
    const updatedUser = { ...mockUser, phoneNumber: "+265999000999" };
    vi.mocked(prisma.mobileUser.findFirst as any).mockResolvedValue(mockUser);
    vi.mocked(prisma.mobileUserProfile.upsert as any).mockResolvedValue({});
    vi.mocked(prisma.mobileUser.update as any).mockResolvedValue(updatedUser);
    vi.mocked(prisma.mobileUserProfile.findUnique as any).mockResolvedValue({
      secondaryPhone: "+265999000333",
    });

    const res = await PATCH(
      makeRequest("PATCH", {
        firstName: "Jane",
        phone: "+265999000999",
        secondaryPhone: "+265999000333",
      }),
      routeParams
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.message).toBe("User updated successfully");
    expect(body.data.phone).toBe("+265999000999");
    expect(body.data.secondaryPhone).toBe("+265999000333");
  });
});

// ---------------------------------------------------------------------------
// DELETE
// ---------------------------------------------------------------------------
describe("DELETE /api/users/[customerNumber]", () => {
  beforeEach(() => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "users:delete", requiresApproval: false },
    } as any);
  });

  it("returns 401 when unauthorized", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      authorized: false,
      response: new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
      }) as any,
    } as any);

    const res = await DELETE(makeRequest("DELETE"), routeParams);
    expect(res.status).toBe(401);
  });

  it("returns 404 when user not found", async () => {
    vi.mocked(prisma.mobileUser.findFirst as any).mockResolvedValue(null);

    const res = await DELETE(makeRequest("DELETE"), routeParams);
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Not found");
  });

  it("returns 202 when requiresApproval", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "users:delete", requiresApproval: true },
    } as any);
    vi.mocked(prisma.mobileUser.findFirst as any).mockResolvedValue(mockUser);
    vi.mocked(checkApprovalRequired as any).mockResolvedValue({
      approvalRequired: true,
      approvalRequest: { _id: { toString: () => "appr-delete-1" } },
      message: "Requires approval",
    });

    const res = await DELETE(makeRequest("DELETE"), routeParams);
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.status).toBe("pending_approval");
    expect(body.approvalId).toBe("appr-delete-1");
    expect(body.message).toBe("Operation submitted for approval");
  });

  it("returns 200 on successful deregistration and calls $transaction", async () => {
    vi.mocked(prisma.mobileUser.findFirst as any).mockResolvedValue(mockUser);

    const res = await DELETE(makeRequest("DELETE"), routeParams);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data).toBeNull();
    expect(body.message).toBe("User deregistered successfully");
    expect(prisma.$transaction).toHaveBeenCalledOnce();
  });
});
