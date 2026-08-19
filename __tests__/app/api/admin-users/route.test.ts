import { describe, it, expect, vi, beforeEach } from "vitest";
import { POST } from "@/app/api/admin-users/route";
import { NextRequest } from "next/server";

vi.mock("@/lib/middleware/verify-third-party-token", () => ({
  verifyThirdPartyRequest: vi.fn(),
  logThirdPartyAccess: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn(),
}));

vi.mock("@/lib/services/admin-user-service", () => ({
  createAdminUserWithSetup: vi.fn(),
}));

import { verifyThirdPartyRequest } from "@/lib/middleware/verify-third-party-token";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { createAdminUserWithSetup } from "@/lib/services/admin-user-service";

function makeRequest(body: object) {
  return new NextRequest("http://localhost/api/admin-users", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const mockAuth = {
  authorized: true,
  clientId: "client-1",
  payload: { clientId: "client-1", clientName: "Test Client" },
  matchedPermission: { key: "admin-users:create", requiresApproval: false },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(verifyThirdPartyRequest).mockResolvedValue(mockAuth as any);
});

describe("POST /api/admin-users", () => {
  it("returns 400 when required fields are missing", async () => {
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false } as any);
    const res = await POST(makeRequest({ email: "admin@example.com" }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Validation failed");
    expect(body.message).toBe("email, name, and roleId are required");
  });

  it("returns 500 when creation fails (e.g. duplicate email)", async () => {
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false } as any);
    vi.mocked(createAdminUserWithSetup as any).mockResolvedValue({
      success: false,
      message: "User with this email already exists",
    });
    const res = await POST(
      makeRequest({ email: "admin@example.com", name: "Admin User", roleId: 1 })
    );
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  it("returns 202 when requiresApproval is true", async () => {
    vi.mocked(verifyThirdPartyRequest).mockResolvedValue({
      ...mockAuth,
      matchedPermission: { key: "admin-users:create", requiresApproval: true },
    } as any);
    vi.mocked(checkApprovalRequired).mockResolvedValue({
      approvalRequired: true,
      approvalRequest: { _id: { toString: () => "appr-1" } },
      message: "Requires approval",
    } as any);

    const res = await POST(
      makeRequest({ email: "admin@example.com", name: "Admin User", roleId: 1 })
    );
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.status).toBe("pending_approval");
    expect(body.approvalId).toBe("appr-1");
  });

  it("returns 201 and creates admin user", async () => {
    vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false } as any);
    vi.mocked(createAdminUserWithSetup as any).mockResolvedValue({
      success: true,
      user: { id: 1, email: "admin@example.com", name: "Admin User" },
      message: "Admin user created successfully",
    });

    const res = await POST(
      makeRequest({ email: "admin@example.com", name: "Admin User", roleId: 1 })
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.email).toBe("admin@example.com");
    expect(body.data.name).toBe("Admin User");
    expect(body.data.passwordHash).toBeUndefined();
  });
});
