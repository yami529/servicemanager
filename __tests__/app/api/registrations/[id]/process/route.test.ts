// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth/middleware", () => ({
  requireAuth: vi.fn(),
}));

vi.mock("@/lib/auth/acl", () => ({
  hasPermission: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    requestedRegistration: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    adminWebUser: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn(),
}));

vi.mock("@/lib/services/registration-approval-service", () => ({
  processRegistrationValidation: vi.fn(),
}));

import { POST } from "@/app/api/registrations/[id]/process/route";
import { requireAuth } from "@/lib/auth/middleware";
import { hasPermission } from "@/lib/auth/acl";
import { prisma } from "@/lib/db/prisma";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { processRegistrationValidation } from "@/lib/services/registration-approval-service";

function makeRequest() {
  return new NextRequest("http://localhost/api/registrations/1/process", {
    method: "POST",
  });
}

const params = { params: Promise.resolve({ id: "1" }) };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAuth).mockResolvedValue({ userId: 42, username: "admin", context: "ADMIN" } as any);
  vi.mocked(hasPermission).mockResolvedValue(true);
  vi.mocked(prisma.requestedRegistration.findUnique as any).mockResolvedValue({
    id: 1,
    status: "PENDING",
  });
  vi.mocked(prisma.adminWebUser.findUnique as any).mockResolvedValue({
    name: "Jane Admin",
    email: "jane@fdh.test",
  });
});

describe("POST /api/registrations/[id]/process", () => {
  it("returns 400 for a non-numeric id", async () => {
    const res = await POST(makeRequest(), { params: Promise.resolve({ id: "abc" }) });
    expect(res.status).toBe(400);
  });

  it("returns 401 when there is no authenticated admin", async () => {
    vi.mocked(requireAuth).mockResolvedValue(null);

    const res = await POST(makeRequest(), params);
    expect(res.status).toBe(401);
    expect(hasPermission).not.toHaveBeenCalled();
  });

  it("returns 403 when the admin lacks registration_requests:approve", async () => {
    vi.mocked(hasPermission).mockResolvedValue(false);

    const res = await POST(makeRequest(), params);
    expect(res.status).toBe(403);
    expect(checkApprovalRequired).not.toHaveBeenCalled();
  });

  it("returns 404 when the registration does not exist", async () => {
    vi.mocked(prisma.requestedRegistration.findUnique as any).mockResolvedValue(null);

    const res = await POST(makeRequest(), params);
    expect(res.status).toBe(404);
  });

  it("returns 400 when the registration is no longer PENDING", async () => {
    vi.mocked(prisma.requestedRegistration.findUnique as any).mockResolvedValue({
      id: 1,
      status: "APPROVED",
    });

    const res = await POST(makeRequest(), params);
    expect(res.status).toBe(400);
    expect(checkApprovalRequired).not.toHaveBeenCalled();
  });

  it("gates behind maker/checker and returns 202 without running validation when approval is required", async () => {
    vi.mocked(checkApprovalRequired as any).mockResolvedValue({
      approvalRequired: true,
      approvalRequest: { _id: { toString: () => "appr-1" } },
      message: "This action requires 2 approval level(s) and has been submitted for review.",
    });

    const res = await POST(makeRequest(), params);
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body.status).toBe("pending_approval");
    expect(body.approvalId).toBe("appr-1");
    expect(processRegistrationValidation).not.toHaveBeenCalled();
  });

  it("passes the acting admin's identity and target entity to checkApprovalRequired", async () => {
    vi.mocked(checkApprovalRequired as any).mockResolvedValue({ approvalRequired: false });
    vi.mocked(processRegistrationValidation as any).mockResolvedValue({
      httpStatus: 200,
      body: { success: true, status: "APPROVED" },
    });

    await POST(makeRequest(), params);

    expect(checkApprovalRequired).toHaveBeenCalledWith(
      "REGISTRATION_APPROVE",
      { registrationId: 1, processedBy: 42 },
      "42",
      "Jane Admin",
      "jane@fdh.test",
      "RequestedRegistration",
      "1"
    );
  });

  it("runs validation and returns its result when approval is not required", async () => {
    vi.mocked(checkApprovalRequired as any).mockResolvedValue({ approvalRequired: false });
    vi.mocked(processRegistrationValidation as any).mockResolvedValue({
      httpStatus: 200,
      body: { success: true, status: "APPROVED", accountsFound: 2 },
    });

    const res = await POST(makeRequest(), params);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("APPROVED");
    expect(processRegistrationValidation).toHaveBeenCalledWith(1, 42);
  });

  it("returns 500 on unexpected error", async () => {
    vi.mocked(prisma.requestedRegistration.findUnique as any).mockRejectedValue(new Error("DB down"));

    const res = await POST(makeRequest(), params);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe("Validation failed");
  });
});
