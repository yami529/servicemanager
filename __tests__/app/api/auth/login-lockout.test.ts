import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    adminWebUser: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("bcryptjs", () => ({
  default: { compare: vi.fn() },
}));

vi.mock("@/lib/auth/jwt", () => ({
  generateToken: vi.fn(() => "mock-token"),
}));

vi.mock("@/lib/services/configuration-service", () => ({
  ConfigurationService: { getPasswordExpiryDays: vi.fn().mockResolvedValue(0) },
}));

vi.mock("@/lib/audit", () => ({
  auditLogger: { log: vi.fn() },
  AuditEventType: {
    ADMIN_USER_LOCKED: "admin.user_locked",
    ADMIN_LOGIN: "admin.login",
    ADMIN_LOGIN_FAILED: "admin.login_failed",
  },
  AuditUserType: { ADMIN: "ADMIN" },
  AuditStatus: { SUCCESS: "SUCCESS", FAILURE: "FAILURE" },
}));

import { POST } from "@/app/api/auth/login/route";
import { prisma } from "@/lib/db/prisma";
import bcrypt from "bcryptjs";

function makeRequest(body: object) {
  return new NextRequest("http://localhost/api/auth/login", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

const baseUser = {
  id: 1,
  email: "admin@example.com",
  name: "Admin",
  passwordHash: "hashed",
  isActive: true,
  lockedAt: null,
  failedLoginAttempts: 0,
  passwordChangedAt: new Date(),
};

beforeEach(() => vi.clearAllMocks());

describe("POST /api/auth/login — lockout", () => {
  it("returns 401 with locked message when lockedAt is set", async () => {
    (prisma.adminWebUser.findFirst as any).mockResolvedValue({
      ...baseUser,
      lockedAt: new Date(),
    });

    const res = await POST(makeRequest({ email: "admin@example.com", password: "any" }));
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.error).toBe(
      "Account locked. Please contact your administrator."
    );
    expect(prisma.adminWebUser.update).not.toHaveBeenCalled();
  });

  it("increments failedLoginAttempts on wrong password (below threshold)", async () => {
    (prisma.adminWebUser.findFirst as any).mockResolvedValue({
      ...baseUser,
      failedLoginAttempts: 1,
    });
    (bcrypt.compare as any).mockResolvedValue(false);
    (prisma.adminWebUser.update as any).mockResolvedValue({});

    const res = await POST(makeRequest({ email: "admin@example.com", password: "wrong" }));
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.error).toBe("Invalid email or password");
    expect(prisma.adminWebUser.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { failedLoginAttempts: 2 },
    });
  });

  it("locks account and returns locked message on 3rd wrong attempt", async () => {
    (prisma.adminWebUser.findFirst as any).mockResolvedValue({
      ...baseUser,
      failedLoginAttempts: 2,
    });
    (bcrypt.compare as any).mockResolvedValue(false);
    (prisma.adminWebUser.update as any).mockResolvedValue({});

    const res = await POST(makeRequest({ email: "admin@example.com", password: "wrong" }));
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.error).toBe(
      "Account locked. Please contact your administrator."
    );
    expect(prisma.adminWebUser.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1 },
        data: expect.objectContaining({
          failedLoginAttempts: 3,
          lockedAt: expect.any(Date),
        }),
      })
    );
  });

  it("resets counter and clears lockedAt on successful login", async () => {
    (prisma.adminWebUser.findFirst as any).mockResolvedValue({
      ...baseUser,
      failedLoginAttempts: 2,
    });
    (bcrypt.compare as any).mockResolvedValue(true);
    (prisma.adminWebUser.update as any).mockResolvedValue({});

    const res = await POST(makeRequest({ email: "admin@example.com", password: "correct" }));

    expect(res.status).toBe(200);
    expect(prisma.adminWebUser.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { failedLoginAttempts: 0, lockedAt: null },
    });
  });
});
