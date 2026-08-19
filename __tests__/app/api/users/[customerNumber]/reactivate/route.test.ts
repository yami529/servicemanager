import { describe, it, expect, vi, beforeEach } from "vitest";
import { POST } from "@/app/api/users/[customerNumber]/reactivate/route";
import { NextRequest } from "next/server";

vi.mock("@/lib/middleware/verify-third-party-token", () => ({
  verifyThirdPartyRequest: vi.fn(),
  logThirdPartyAccess: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUser: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn(),
}));

vi.mock("@/lib/services/user-reactivation", () => ({
  reactivateMobileUser: vi.fn(),
}));

import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import { prisma } from "@/lib/db/prisma";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { reactivateMobileUser } from "@/lib/services/user-reactivation";

const CUSTOMER_NUMBER = "C001";

function makeRequest() {
  return new NextRequest(
    `http://localhost/api/users/${CUSTOMER_NUMBER}/reactivate`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    }
  );
}

const routeParams = { params: Promise.resolve({ customerNumber: CUSTOMER_NUMBER }) };

const mockAuth = {
  authorized: true,
  clientId: "client-1",
  payload: { clientId: "client-1" },
  matchedPermission: { key: "users:reactivate", requiresApproval: false },
};

const mockBlockedUser = {
  id: 1,
  customerNumber: CUSTOMER_NUMBER,
  username: "testuser",
  phoneNumber: "+265999000111",
  context: "MOBILE_BANKING",
  isActive: false,
  isBlocked: true,
  blockedAt: new Date("2024-01-01"),
  createdAt: new Date("2024-01-01"),
  updatedAt: new Date("2024-01-01"),
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(verifyThirdPartyRequest).mockResolvedValue(mockAuth as any);
});

describe("POST /api/users/[customerNumber]/reactivate", () => {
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

  it("returns 404 when user not found", async () => {
    vi.mocked(prisma.mobileUser.findMany as any).mockResolvedValue([]);

    const res = await POST(makeRequest(), routeParams);
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Not found");
  });

  it("returns 409 when user is not blocked", async () => {
    vi.mocked(prisma.mobileUser.findMany as any).mockResolvedValue([
      {
        ...mockBlockedUser,
        isBlocked: false,
      },
    ]);

    const res = await POST(makeRequest(), routeParams);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Conflict");
    expect(body.message).toBe("No blocked users found for this customer number");
  });

  it("returns 202 when requiresApproval", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "users:reactivate", requiresApproval: true },
    } as any);
    vi.mocked(prisma.mobileUser.findMany as any).mockResolvedValue([mockBlockedUser]);
    vi.mocked(checkApprovalRequired as any).mockResolvedValue({
      approvalRequired: true,
      approvalRequest: { _id: { toString: () => "appr-reactivate-1" } },
      message: "Requires approval",
    });

    const res = await POST(makeRequest(), routeParams);
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.status).toBe("pending_approval");
    expect(body.approvalId).toBe("appr-reactivate-1");
    expect(body.message).toBe("Operation submitted for approval");
  });

  it("returns 200 and reactivates user on success", async () => {
    vi.mocked(prisma.mobileUser.findMany as any).mockResolvedValue([mockBlockedUser]);
    vi.mocked(reactivateMobileUser as any).mockResolvedValue({
      success: true,
      userId: 1,
      tempPassword: "123456",
      message: "User reactivated successfully",
    });

    const res = await POST(makeRequest(), routeParams);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.userIds).toEqual([1]);
    expect(body.message).toBe("1 user(s) reactivated successfully");
    expect(reactivateMobileUser).toHaveBeenCalledWith(1, "client-1");
  });

  it("returns 500 when reactivation service throws", async () => {
    vi.mocked(prisma.mobileUser.findMany as any).mockResolvedValue([mockBlockedUser]);
    vi.mocked(reactivateMobileUser as any).mockRejectedValue(new Error("DB error"));

    const res = await POST(makeRequest(), routeParams);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Internal server error");
  });
});
