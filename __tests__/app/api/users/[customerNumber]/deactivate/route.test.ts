import { describe, it, expect, vi, beforeEach } from "vitest";
import { POST } from "@/app/api/users/[customerNumber]/deactivate/route";
import { NextRequest } from "next/server";

vi.mock("@/lib/middleware/verify-third-party-token", () => ({
  verifyThirdPartyRequest: vi.fn(),
  logThirdPartyAccess: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUser: {
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    deviceSession: {
      updateMany: vi.fn(),
    },
    $transaction: vi.fn().mockImplementation(async (fn: any) => {
      const tx = {
        mobileUser: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
        deviceSession: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
      };
      return await fn(tx);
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

function makeRequest(body?: object) {
  return new NextRequest(
    `http://localhost/api/users/${CUSTOMER_NUMBER}/deactivate`,
    {
      method: "POST",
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
  matchedPermission: { key: "users:deactivate", requiresApproval: false },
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
  createdAt: new Date("2024-01-01"),
  updatedAt: new Date("2024-01-01"),
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(verifyThirdPartyRequest).mockResolvedValue(mockAuth as any);
});

describe("POST /api/users/[customerNumber]/deactivate", () => {
  it("returns 401 when unauthorized", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      authorized: false,
      response: new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
      }) as any,
    } as any);

    const res = await POST(makeRequest(), routeParams);
    expect(res.status).toBe(401);
  });

  it("returns 404 when no users found", async () => {
    vi.mocked(prisma.mobileUser.findMany as any).mockResolvedValue([]);

    const res = await POST(makeRequest(), routeParams);
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Not found");
    expect(body.message).toBe("No users found for this customer number");
  });

  it("returns 409 when all users are already blocked", async () => {
    vi.mocked(prisma.mobileUser.findMany as any).mockResolvedValue([
      { ...mockUser, isBlocked: true, isActive: false },
    ]);

    const res = await POST(makeRequest(), routeParams);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Conflict");
    expect(body.message).toBe("All users are already blocked");
  });

  it("returns 202 when requiresApproval", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "users:deactivate", requiresApproval: true },
    } as any);
    vi.mocked(prisma.mobileUser.findMany as any).mockResolvedValue([mockUser]);
    vi.mocked(checkApprovalRequired as any).mockResolvedValue({
      approvalRequired: true,
      approvalRequest: { _id: { toString: () => "appr-block-1" } },
      message: "Requires approval",
    });

    const res = await POST(makeRequest({ blockReason: "Suspicious activity" }), routeParams);
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.status).toBe("pending_approval");
    expect(body.approvalId).toBe("appr-block-1");
    expect(body.message).toBe("Operation submitted for approval");
  });

  it("returns 200 and blocks users on success", async () => {
    vi.mocked(prisma.mobileUser.findMany as any).mockResolvedValue([mockUser]);

    const res = await POST(makeRequest({ blockReason: "Fraud" }), routeParams);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.blockedCount).toBe(1);
    expect(body.message).toBe("1 user(s) blocked successfully");
    expect(prisma.$transaction).toHaveBeenCalledOnce();
  });

  it("blocks only users that are not already blocked", async () => {
    vi.mocked(prisma.mobileUser.findMany as any).mockResolvedValue([
      mockUser,
      { ...mockUser, id: 2, isBlocked: true, isActive: false },
    ]);

    const res = await POST(makeRequest(), routeParams);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.blockedCount).toBe(1);
    expect(prisma.$transaction).toHaveBeenCalledOnce();
  });

  it("returns 500 when database throws", async () => {
    vi.mocked(prisma.mobileUser.findMany as any).mockRejectedValue(new Error("DB error"));

    const res = await POST(makeRequest(), routeParams);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Internal server error");
    expect(body.message).toBe("Failed to block users");
  });
});
