import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    adminWebUser: { findUnique: vi.fn() },
    adminWebPasswordResetToken: {
      deleteMany: vi.fn(),
      create: vi.fn(),
    },
  },
}));

vi.mock("@/lib/services/email", () => ({
  emailService: { sendEmail: vi.fn() },
}));

import { POST } from "@/app/api/auth/forgot-password/route";
import { prisma } from "@/lib/db/prisma";

function makeRequest(body: object) {
  return new NextRequest("http://localhost/api/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => vi.clearAllMocks());

describe("POST /api/auth/forgot-password — locked accounts", () => {
  it("returns generic success without sending email when account is locked", async () => {
    (prisma.adminWebUser.findUnique as any).mockResolvedValue({
      id: 1,
      email: "admin@example.com",
      name: "Admin",
      isActive: true,
      lockedAt: new Date(),
    });

    const res = await POST(makeRequest({ email: "admin@example.com" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.message).toBe("If an account exists, a reset link has been sent.");
    expect(prisma.adminWebPasswordResetToken.create).not.toHaveBeenCalled();
  });

  it("sends reset email normally for active unlocked account", async () => {
    (prisma.adminWebUser.findUnique as any).mockResolvedValue({
      id: 1,
      email: "admin@example.com",
      name: "Admin",
      isActive: true,
      lockedAt: null,
    });
    (prisma.adminWebPasswordResetToken.deleteMany as any).mockResolvedValue({});
    (prisma.adminWebPasswordResetToken.create as any).mockResolvedValue({ token: "tok" });

    const res = await POST(makeRequest({ email: "admin@example.com" }));

    expect(res.status).toBe(200);
    expect(prisma.adminWebPasswordResetToken.create).toHaveBeenCalled();
  });
});
