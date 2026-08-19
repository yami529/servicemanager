import { describe, it, expect, vi, beforeEach } from "vitest";
import { POST } from "@/app/api/users/[customerNumber]/reset-password/route";
import { NextRequest } from "next/server";

vi.mock("@/lib/middleware/verify-third-party-token", () => ({
  verifyThirdPartyRequest: vi.fn(),
  logThirdPartyAccess: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUser: {
      findMany: vi.fn(),
      update: vi.fn(),
    },
    mobileUserProfile: {
      findUnique: vi.fn().mockResolvedValue({ email: "test@example.com" }),
    },
  },
}));

vi.mock("@/lib/db/redis", () => ({
  redis: {
    set: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/lib/services/sms", () => ({
  ESBSMSService: {
    sendSMS: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/lib/services/email", () => ({
  emailService: {
    sendTemporaryPassword: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn(),
}));

vi.mock("@/lib/approval/dispatcher", () => ({
  executeApprovalRequest: vi.fn(),
}));

import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import { prisma } from "@/lib/db/prisma";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { executeApprovalRequest } from "@/lib/approval/dispatcher";

function makeRequest(body?: object) {
  return new NextRequest(
    "http://localhost/api/users/CUS001/reset-password",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    }
  );
}

const mockAuth = {
  authorized: true,
  clientId: "client-1",
  payload: { clientId: "client-1" },
  matchedPermission: { key: "users:reset-password", requiresApproval: false },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(verifyThirdPartyRequest).mockResolvedValue(mockAuth as any);
});

describe("POST /api/users/[customerNumber]/reset-password", () => {
  it("resets password for active users", async () => {
    vi.mocked(prisma.mobileUser.findMany as any).mockResolvedValue([
      {
        id: 1,
        customerNumber: "CUS001",
        context: "MOBILE_BANKING",
        phoneNumber: "+265****0001",
        smsNotifications: true,
        emailNotifications: true,
        isDeregistered: false,
        username: "user1",
      },
    ]);
    vi.mocked(executeApprovalRequest as any).mockResolvedValue({
      success: true,
      count: 1,
      results: [{ userId: 1, customerNumber: "CUS001" }],
    });

    const res = await POST(makeRequest(), {
      params: Promise.resolve({ customerNumber: "CUS001" }),
    });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.resetCount).toBe(1);
    expect(body.resetMemorableWord).toBe(false);
    expect(executeApprovalRequest).toHaveBeenCalled();
  });

  it("rejects when no users found", async () => {
    vi.mocked(prisma.mobileUser.findMany as any).mockResolvedValue([]);

    const res = await POST(makeRequest(), {
      params: Promise.resolve({ customerNumber: "UNKNOWN" }),
    });
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.success).toBe(false);
    expect(body.error).toBe("Not found");
  });

  it("rejects when all users are deregistered", async () => {
    vi.mocked(prisma.mobileUser.findMany as any).mockResolvedValue([
      {
        id: 1,
        customerNumber: "CUS001",
        context: "MOBILE_BANKING",
        isDeregistered: true,
      },
    ]);

    const res = await POST(makeRequest(), {
      params: Promise.resolve({ customerNumber: "CUS001" }),
    });
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.success).toBe(false);
    expect(body.error).toBe("Conflict");
  });

  it("returns pending approval when approval is required", async () => {
    vi.mocked(prisma.mobileUser.findMany as any).mockResolvedValue([
      {
        id: 1,
        customerNumber: "CUS001",
        context: "MOBILE_BANKING",
        phoneNumber: "+265****0001",
        smsNotifications: true,
        emailNotifications: true,
        isDeregistered: false,
        username: "user1",
      },
    ]);
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "users:reset-password", requiresApproval: true },
    } as any);
    vi.mocked(checkApprovalRequired as any).mockResolvedValue({
      approvalRequired: true,
      approvalRequest: { _id: { toString: () => "approval-123" } },
    });

    const res = await POST(makeRequest(), {
      params: Promise.resolve({ customerNumber: "CUS001" }),
    });
    const body = await res.json();

    expect(res.status).toBe(202);
    expect(body.status).toBe("pending_approval");
    expect(body.approvalId).toBe("approval-123");
  });

  it("passes resetMemorableWord option through", async () => {
    vi.mocked(prisma.mobileUser.findMany as any).mockResolvedValue([
      {
        id: 1,
        customerNumber: "CUS001",
        context: "MOBILE_BANKING",
        phoneNumber: "+265****0001",
        smsNotifications: true,
        emailNotifications: true,
        isDeregistered: false,
        username: "user1",
      },
    ]);
    vi.mocked(executeApprovalRequest as any).mockResolvedValue({
      success: true,
      count: 1,
      results: [{ userId: 1, customerNumber: "CUS001" }],
    });

    const res = await POST(makeRequest({ resetMemorableWord: true }), {
      params: Promise.resolve({ customerNumber: "CUS001" }),
    });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.resetMemorableWord).toBe(true);
    expect(executeApprovalRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          resetMemorableWord: true,
        }),
      })
    );
  });
});
