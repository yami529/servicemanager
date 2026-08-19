import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/merchants/route";
import { GET, PATCH, DELETE } from "@/app/api/merchants/[customerNumber]/route";
import { POST as POST_ASSIGN_USER } from "@/app/api/merchants/[customerNumber]/users/route";
import { DELETE as DELETE_REMOVE_USER } from "@/app/api/merchants/[customerNumber]/users/[userCustomerNumber]/route";

vi.mock("@/lib/middleware/verify-third-party-token", () => ({
  verifyThirdPartyRequest: vi.fn(),
  logThirdPartyAccess: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    merchant: {
      create: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    mobileUser: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
    mobileDevice: {
      deleteMany: vi.fn(),
    },
    deviceSession: {
      updateMany: vi.fn(),
    },
    requestedRegistration: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    thirdPartyAccessLog: {
      create: vi.fn().mockResolvedValue(undefined),
    },
    $transaction: vi.fn((ops: any[]) => Promise.all(ops)),
  },
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn(),
}));

vi.mock("@/lib/services/registration-processor", () => ({
  autoProcessRegistration: vi.fn().mockResolvedValue(undefined),
}));

import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import { prisma } from "@/lib/db/prisma";
import { checkApprovalRequired } from "@/lib/approval/server-guard";

function makeRequest(url: string, method: string, body?: object) {
  return new NextRequest(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
}

const mockAuth = {
  authorized: true,
  clientId: "client-1",
  payload: { clientId: "client-1" },
  matchedPermission: { key: "merchants:create", requiresApproval: false },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(verifyThirdPartyRequest).mockResolvedValue(mockAuth as any);
});

// ---------------------------------------------------------------------------
// POST /api/merchants
// ---------------------------------------------------------------------------
describe("POST /api/merchants", () => {
  it("returns 400 when name is missing", async () => {
    const res = await POST(makeRequest("http://localhost/api/merchants", "POST", { description: "Test" }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Validation failed");
  });

  it("creates merchant and returns 201", async () => {
    const mockMerchant = {
      id: "merchant-1",
      name: "Test Merchant",
      description: "A test merchant",
      paymentAccountNumber: "ACC001",
      customerNumber: "C001",
      isActive: true,
    };
    vi.mocked(prisma.merchant.create as any).mockResolvedValue(mockMerchant);

    const res = await POST(
      makeRequest("http://localhost/api/merchants", "POST", {
        name: "Test Merchant",
        description: "A test merchant",
        paymentAccountNumber: "ACC001",
        customerNumber: "C001",
        isActive: true,
      })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.id).toBe("merchant-1");
    expect(body.message).toBe("Merchant created successfully");
  });

  it("returns 202 when requiresApproval is true", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "merchants:create", requiresApproval: true },
    } as any);
    vi.mocked(checkApprovalRequired as any).mockResolvedValue({
      approvalRequired: true,
      approvalRequest: { _id: { toString: () => "appr-1" } },
      message: "Requires approval",
    });

    const res = await POST(
      makeRequest("http://localhost/api/merchants", "POST", { name: "Test Merchant", customerNumber: "C001" })
    );
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.status).toBe("pending_approval");
    expect(body.approvalId).toBe("appr-1");
  });
});

// ---------------------------------------------------------------------------
// GET /api/merchants/[id]
// ---------------------------------------------------------------------------
const MERCHANT_CUSTOMER_NUMBER = "C001";

function makeMerchantParams(customerNumber: string = MERCHANT_CUSTOMER_NUMBER) {
  return { params: Promise.resolve({ customerNumber }) };
}

describe("GET /api/merchants/[customerNumber]", () => {
  beforeEach(() => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "merchants:read", requiresApproval: false },
    } as any);
  });

  it("returns 404 when merchant not found", async () => {
    vi.mocked(prisma.merchant.findUnique as any).mockResolvedValue(null);

    const res = await GET(makeRequest(`http://localhost/api/merchants/${MERCHANT_CUSTOMER_NUMBER}`, "GET"), makeMerchantParams());
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Not found");
  });

  it("returns 200 with merchant including accounts and users", async () => {
    const mockMerchant = {
      id: "merchant-1",
      customerNumber: MERCHANT_CUSTOMER_NUMBER,
      name: "Test Merchant",
      accounts: [
        { id: 1, accountNumber: "ACC001", isActive: true },
      ],
    };
    vi.mocked(prisma.merchant.findUnique as any).mockResolvedValue(mockMerchant);
    vi.mocked(prisma.mobileUser.findMany as any).mockResolvedValue([
      { customerNumber: "C001", username: "user1" },
    ]);

    const res = await GET(makeRequest(`http://localhost/api/merchants/${MERCHANT_CUSTOMER_NUMBER}`, "GET"), makeMerchantParams());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.customerNumber).toBe(MERCHANT_CUSTOMER_NUMBER);
    expect(body.data.accounts).toHaveLength(1);
    expect(body.data.users).toHaveLength(1);
    expect(body.data.users[0].customerNumber).toBe("C001");
  });
});

// ---------------------------------------------------------------------------
// PATCH /api/merchants/[id]
// ---------------------------------------------------------------------------
describe("PATCH /api/merchants/[customerNumber]", () => {
  beforeEach(() => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "merchants:update", requiresApproval: false },
    } as any);
  });

  it("returns 404 when merchant not found", async () => {
    vi.mocked(prisma.merchant.findUnique as any).mockResolvedValue(null);

    const res = await PATCH(
      makeRequest(`http://localhost/api/merchants/${MERCHANT_CUSTOMER_NUMBER}`, "PATCH", { name: "Updated" }),
      makeMerchantParams()
    );
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Not found");
  });

  it("updates merchant and returns 200", async () => {
    vi.mocked(prisma.merchant.findUnique as any).mockResolvedValue({ id: "merchant-1", customerNumber: MERCHANT_CUSTOMER_NUMBER, name: "Old Name" });
    vi.mocked(prisma.merchant.update as any).mockResolvedValue({ id: "merchant-1", customerNumber: MERCHANT_CUSTOMER_NUMBER, name: "Updated Name" });

    const res = await PATCH(
      makeRequest(`http://localhost/api/merchants/${MERCHANT_CUSTOMER_NUMBER}`, "PATCH", { name: "Updated Name" }),
      makeMerchantParams()
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.name).toBe("Updated Name");
  });

  it("returns 202 when requiresApproval is true", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "merchants:update", requiresApproval: true },
    } as any);
    vi.mocked(prisma.merchant.findUnique as any).mockResolvedValue({ id: "merchant-1", customerNumber: MERCHANT_CUSTOMER_NUMBER, name: "Old Name" });
    vi.mocked(checkApprovalRequired as any).mockResolvedValue({
      approvalRequired: true,
      approvalRequest: { _id: { toString: () => "appr-2" } },
      message: "Requires approval",
    });

    const res = await PATCH(
      makeRequest(`http://localhost/api/merchants/${MERCHANT_CUSTOMER_NUMBER}`, "PATCH", { name: "Updated Name" }),
      makeMerchantParams()
    );
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.status).toBe("pending_approval");
  });
});

// ---------------------------------------------------------------------------
// DELETE /api/merchants/[id]
// ---------------------------------------------------------------------------
describe("DELETE /api/merchants/[customerNumber]", () => {
  beforeEach(() => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "merchants:delete", requiresApproval: false },
    } as any);
  });

  it("returns 404 when merchant not found", async () => {
    vi.mocked(prisma.merchant.findUnique as any).mockResolvedValue(null);

    const res = await DELETE(makeRequest(`http://localhost/api/merchants/${MERCHANT_CUSTOMER_NUMBER}`, "DELETE"), makeMerchantParams());
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Not found");
  });

  it("deactivates merchant and returns 200", async () => {
    vi.mocked(prisma.merchant.findUnique as any).mockResolvedValue({ id: "merchant-1", customerNumber: MERCHANT_CUSTOMER_NUMBER, name: "Test Merchant", isActive: true });
    vi.mocked(prisma.merchant.update as any).mockResolvedValue({ id: "merchant-1", customerNumber: MERCHANT_CUSTOMER_NUMBER, name: "Test Merchant", isActive: false });

    const res = await DELETE(makeRequest(`http://localhost/api/merchants/${MERCHANT_CUSTOMER_NUMBER}`, "DELETE"), makeMerchantParams());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.message).toBe("Merchant deactivated successfully");
    expect(prisma.merchant.update).toHaveBeenCalledWith({
      where: { customerNumber: MERCHANT_CUSTOMER_NUMBER },
      data: { isActive: false },
    });
  });
});

// ---------------------------------------------------------------------------
// POST /api/merchants/[customerNumber]/users
// ---------------------------------------------------------------------------
describe("POST /api/merchants/[customerNumber]/users", () => {
  beforeEach(() => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "merchant-users:assign", requiresApproval: false },
    } as any);
  });

  it("returns 400 when customer_number is missing", async () => {
    vi.mocked(prisma.merchant.findUnique as any).mockResolvedValue({ id: "merchant-1", customerNumber: MERCHANT_CUSTOMER_NUMBER, name: "Test Merchant" });

    const res = await POST_ASSIGN_USER(
      makeRequest(`http://localhost/api/merchants/${MERCHANT_CUSTOMER_NUMBER}/users`, "POST", {}),
      makeMerchantParams()
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Validation failed");
  });

  it("returns 404 when merchant not found", async () => {
    vi.mocked(prisma.merchant.findUnique as any).mockResolvedValue(null);

    const res = await POST_ASSIGN_USER(
      makeRequest(`http://localhost/api/merchants/${MERCHANT_CUSTOMER_NUMBER}/users`, "POST", { phone_number: "+265999000111", customer_number: MERCHANT_CUSTOMER_NUMBER }),
      makeMerchantParams()
    );
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Not found");
  });

  it("creates user registration and returns 201", async () => {
    vi.mocked(prisma.merchant.findUnique as any).mockResolvedValue({ id: "merchant-1", customerNumber: MERCHANT_CUSTOMER_NUMBER, name: "Test Merchant" });
    vi.mocked(prisma.requestedRegistration.findFirst as any).mockResolvedValue(null);
    vi.mocked(prisma.requestedRegistration.create as any).mockResolvedValue({ id: 1, customerNumber: MERCHANT_CUSTOMER_NUMBER, phoneNumber: "+265999000111", status: "PENDING" });

    const res = await POST_ASSIGN_USER(
      makeRequest(`http://localhost/api/merchants/${MERCHANT_CUSTOMER_NUMBER}/users`, "POST", { phone_number: "+265999000111", customer_number: MERCHANT_CUSTOMER_NUMBER }),
      makeMerchantParams()
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.message).toBe("Merchant user registration created and processing started");
  });
});

// ---------------------------------------------------------------------------
// DELETE /api/merchants/[customerNumber]/users/[userCustomerNumber]
// ---------------------------------------------------------------------------
const REMOVE_CUSTOMER_NUMBER = "C001";

function makeRemoveParams(customerNumber: string = MERCHANT_CUSTOMER_NUMBER, userCustomerNumber: string = REMOVE_CUSTOMER_NUMBER) {
  return { params: Promise.resolve({ customerNumber, userCustomerNumber }) };
}

describe("DELETE /api/merchants/[customerNumber]/users/[userCustomerNumber]", () => {
  beforeEach(() => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "merchant-users:remove", requiresApproval: false },
    } as any);
  });

  it("returns 404 when merchant not found", async () => {
    vi.mocked(prisma.merchant.findUnique as any).mockResolvedValue(null);

    const res = await DELETE_REMOVE_USER(
      makeRequest(`http://localhost/api/merchants/${MERCHANT_CUSTOMER_NUMBER}/users/${REMOVE_CUSTOMER_NUMBER}`, "DELETE"),
      makeRemoveParams()
    );
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Not found");
  });

  it("returns 404 when user not found", async () => {
    vi.mocked(prisma.merchant.findUnique as any).mockResolvedValue({ id: "merchant-1", customerNumber: MERCHANT_CUSTOMER_NUMBER, name: "Test Merchant" });
    vi.mocked(prisma.mobileUser.findFirst as any).mockResolvedValue(null);

    const res = await DELETE_REMOVE_USER(
      makeRequest(`http://localhost/api/merchants/${MERCHANT_CUSTOMER_NUMBER}/users/${REMOVE_CUSTOMER_NUMBER}`, "DELETE"),
      makeRemoveParams()
    );
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Not found");
  });

  it("deregisters user and returns 200", async () => {
    vi.mocked(prisma.merchant.findUnique as any).mockResolvedValue({ id: "merchant-1", customerNumber: MERCHANT_CUSTOMER_NUMBER, name: "Test Merchant" });
    vi.mocked(prisma.mobileUser.findFirst as any).mockResolvedValue({ id: 1, customerNumber: REMOVE_CUSTOMER_NUMBER, username: "user1" });
    vi.mocked(prisma.mobileUser.update as any).mockResolvedValue({ id: 1, customerNumber: REMOVE_CUSTOMER_NUMBER, username: "user1" });

    const res = await DELETE_REMOVE_USER(
      makeRequest(`http://localhost/api/merchants/${MERCHANT_CUSTOMER_NUMBER}/users/${REMOVE_CUSTOMER_NUMBER}`, "DELETE"),
      makeRemoveParams()
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.message).toBe("Merchant user deregistered successfully");
  });
});
