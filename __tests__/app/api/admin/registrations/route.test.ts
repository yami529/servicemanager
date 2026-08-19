// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { RegistrationStatus } from "@prisma/client";

vi.mock("@/lib/auth/middleware", () => ({
  withAuth: (handler: any) => (request: any, ...args: any[]) =>
    handler(request, { userId: 42, username: "admin", context: "ADMIN" }, ...args),
}));

vi.mock("@/lib/auth/acl", () => ({
  hasPermission: vi.fn(),
}));

vi.mock("@/lib/services/configuration-service", () => ({
  ConfigurationService: {
    getRegistrationRequestsEnabled: vi.fn(),
  },
}));

vi.mock("@/lib/utils/phone", () => ({
  normalizePhoneNumberAsync: vi.fn((phone: string) => Promise.resolve(phone)),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    requestedRegistration: {
      findFirst: vi.fn(),
    },
    adminWebUser: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn(),
}));

vi.mock("@/lib/services/admin-registration-service", () => ({
  createAdminRegistrationRequest: vi.fn(),
}));

import { POST } from "@/app/api/admin/registrations/route";
import { hasPermission } from "@/lib/auth/acl";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { prisma } from "@/lib/db/prisma";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { createAdminRegistrationRequest } from "@/lib/services/admin-registration-service";

function makeRequest(body: object) {
  return new NextRequest("http://localhost/api/admin/registrations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }) as any;
}

const validBody = {
  phoneNumber: "+265999000111",
  customerNumber: "C001",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(hasPermission).mockResolvedValue(true);
  vi.mocked(ConfigurationService.getRegistrationRequestsEnabled).mockResolvedValue(true);
  vi.mocked(prisma.requestedRegistration.findFirst as any).mockResolvedValue(null);
  vi.mocked(prisma.adminWebUser.findUnique as any).mockResolvedValue({
    name: "Jane Admin",
    email: "jane@fdh.test",
  });
});

describe("POST /api/admin/registrations", () => {
  it("returns 403 when the admin lacks registration_requests:create permission", async () => {
    vi.mocked(hasPermission).mockResolvedValue(false);

    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(403);
    expect(checkApprovalRequired).not.toHaveBeenCalled();
  });

  it("returns 403 when admin registration requests are disabled", async () => {
    vi.mocked(ConfigurationService.getRegistrationRequestsEnabled).mockResolvedValue(false);

    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(403);
  });

  it("returns 400 when phoneNumber is missing", async () => {
    const res = await POST(makeRequest({ customerNumber: "C001" }));
    expect(res.status).toBe(400);
  });

  it("returns 400 when customerNumber is missing", async () => {
    const res = await POST(makeRequest({ phoneNumber: "+265999000111" }));
    expect(res.status).toBe(400);
  });

  it("returns 409 when a pending registration already exists for the customer", async () => {
    vi.mocked(prisma.requestedRegistration.findFirst as any).mockResolvedValue({
      id: 1,
      createdAt: new Date(),
      status: RegistrationStatus.PENDING,
    });

    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(409);
    expect(checkApprovalRequired).not.toHaveBeenCalled();
    expect(createAdminRegistrationRequest).not.toHaveBeenCalled();
  });

  it("gates the creation behind maker/checker and returns 202 without inserting a row when approval is required", async () => {
    vi.mocked(checkApprovalRequired as any).mockResolvedValue({
      approvalRequired: true,
      approvalRequest: { _id: { toString: () => "appr-1" } },
      message: "This action requires 2 approval level(s) and has been submitted for review.",
    });

    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.status).toBe("pending_approval");
    expect(body.approvalId).toBe("appr-1");
    expect(createAdminRegistrationRequest).not.toHaveBeenCalled();
  });

  it("passes the acting admin's identity to checkApprovalRequired", async () => {
    vi.mocked(checkApprovalRequired as any).mockResolvedValue({ approvalRequired: false });
    vi.mocked(createAdminRegistrationRequest as any).mockResolvedValue({ id: 1 });

    await POST(makeRequest(validBody));

    expect(checkApprovalRequired).toHaveBeenCalledWith(
      "ADMIN_REGISTRATION_CREATE",
      expect.objectContaining({ phoneNumber: "+265999000111", customerNumber: "C001" }),
      "42",
      "Jane Admin",
      "jane@fdh.test",
      "RequestedRegistration"
    );
  });

  it("creates the registration request and returns 201 when approval is not required", async () => {
    vi.mocked(checkApprovalRequired as any).mockResolvedValue({ approvalRequired: false });
    vi.mocked(createAdminRegistrationRequest as any).mockResolvedValue({
      id: 1,
      customerNumber: "C001",
      phoneNumber: "+265999000111",
      status: RegistrationStatus.PENDING,
    });

    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(1);
    expect(createAdminRegistrationRequest).toHaveBeenCalledTimes(1);
  });

  it("returns 500 on unexpected error", async () => {
    vi.mocked(prisma.requestedRegistration.findFirst as any).mockRejectedValue(
      new Error("DB connection lost")
    );

    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe("Failed to create registration request");
  });
});
