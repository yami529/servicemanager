import { describe, it, expect, vi, beforeEach } from "vitest";
import { POST } from "@/app/api/users/route";
import { POST as POST_DEACTIVATE } from "@/app/api/users/[customerNumber]/deactivate/route";
import { NextRequest } from "next/server";
import { RegistrationStatus } from "@prisma/client";

vi.mock("@/lib/middleware/verify-third-party-token", () => ({
  verifyThirdPartyRequest: vi.fn(),
  logThirdPartyAccess: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    requestedRegistration: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    thirdPartyAccessLog: {
      create: vi.fn().mockResolvedValue(undefined),
    },
    mobileUser: {
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    deviceSession: {
      updateMany: vi.fn(),
    },
    mobileDevice: {
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn().mockImplementation(async (fn: any) => {
      const tx = {
        mobileUser: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
        deviceSession: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
        mobileDevice: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
      };
      return await fn(tx);
    }),
  },
}));

vi.mock("@/lib/services/registration-processor", () => ({
  autoProcessRegistration: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn(),
}));

import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import { prisma } from "@/lib/db/prisma";
import { checkApprovalRequired } from "@/lib/approval/server-guard";

function makeRequest(body: object) {
  return new NextRequest("http://localhost/api/users", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const mockAuth = {
  authorized: true,
  clientId: "client-1",
  payload: { clientId: "client-1" },
  matchedPermission: { key: "users:create", requiresApproval: false },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(verifyThirdPartyRequest).mockResolvedValue(mockAuth as any);
});

describe("POST /api/users", () => {
  it("returns 401 when auth fails", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      authorized: false,
      response: new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
      }) as any,
    } as any);
    const res = await POST(
      makeRequest({ phone_number: "1234", customer_number: "C001" })
    );
    expect(res.status).toBe(401);
  });

  it("returns 400 when required fields missing", async () => {
    const res = await POST(makeRequest({ first_name: "John" }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Validation failed");
  });

  it("returns 409 when duplicate pending registration exists", async () => {
    vi.mocked(prisma.requestedRegistration.findFirst as any).mockResolvedValue({
      id: 1,
    });
    const res = await POST(
      makeRequest({ phone_number: "+1234", customer_number: "C001" })
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Duplicate registration");
  });

  it("creates registration and returns 201", async () => {
    vi.mocked(prisma.requestedRegistration.findFirst as any).mockResolvedValue(
      null
    );
    vi.mocked(prisma.requestedRegistration.create as any).mockResolvedValue({
      id: 1,
      customerNumber: "C001",
      phoneNumber: "+265999000111",
      status: RegistrationStatus.PENDING,
    });
    const res = await POST(
      makeRequest({ phone_number: "+265999000111", customer_number: "C001" })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(1);
    expect(body.message).toBe(
      "Registration request created and processing started"
    );
  });

  it("returns 202 when requiresApproval is true", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "users:create", requiresApproval: true },
    } as any);
    vi.mocked(checkApprovalRequired as any).mockResolvedValue({
      approvalRequired: true,
      approvalRequest: { _id: { toString: () => "appr-1" } },
      message: "Requires approval",
    });
    const res = await POST(
      makeRequest({ phone_number: "+265999000111", customer_number: "C001" })
    );
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.status).toBe("pending_approval");
    expect(body.approvalId).toBe("appr-1");
    expect(body.message).toBe("Operation submitted for approval");
  });

  it("returns 500 on unexpected error", async () => {
    vi.mocked(prisma.requestedRegistration.findFirst as any).mockRejectedValue(
      new Error("DB connection lost")
    );
    const res = await POST(
      makeRequest({ phone_number: "+265999000111", customer_number: "C001" })
    );
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Internal server error");
  });
});

// ---------------------------------------------------------------------------
// POST /api/users/[customerNumber]/deactivate
// ---------------------------------------------------------------------------
const DEACTIVATE_CUSTOMER_NUMBER = "C001";

function makeDeactivateRequest(customerNumber: string = DEACTIVATE_CUSTOMER_NUMBER) {
  return new NextRequest(
    `http://localhost/api/users/${customerNumber}/deactivate`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    }
  );
}

const deactivateParams = { params: Promise.resolve({ customerNumber: DEACTIVATE_CUSTOMER_NUMBER }) };

describe("POST /api/users/[customerNumber]/deactivate", () => {
  beforeEach(() => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "users:deactivate", requiresApproval: false },
    } as any);
  });

  it("returns 404 when user not found", async () => {
    vi.mocked(prisma.mobileUser.findMany as any).mockResolvedValue([]);

    const res = await POST_DEACTIVATE(makeDeactivateRequest(), deactivateParams);
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Not found");
  });

  it("returns 409 when all users are already blocked", async () => {
    vi.mocked(prisma.mobileUser.findMany as any).mockResolvedValue([
      {
        id: 1,
        customerNumber: DEACTIVATE_CUSTOMER_NUMBER,
        isBlocked: true,
      },
    ]);

    const res = await POST_DEACTIVATE(makeDeactivateRequest(), deactivateParams);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.message).toBe("All users are already blocked");
  });

  it("returns 200 and blocks users on success", async () => {
    const mockUser = {
      id: 1,
      customerNumber: DEACTIVATE_CUSTOMER_NUMBER,
      isBlocked: false,
    };
    vi.mocked(prisma.mobileUser.findMany as any).mockResolvedValue([mockUser]);

    const res = await POST_DEACTIVATE(makeDeactivateRequest(), deactivateParams);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.message).toBe("1 user(s) blocked successfully");
    expect(body.blockedCount).toBe(1);
  });
});
