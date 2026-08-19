import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    adminWebUser: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth/jwt", () => ({
  verifyToken: vi.fn(),
  generateToken: vi.fn().mockReturnValue("fresh-token"),
}));

vi.mock("bcryptjs", () => ({
  default: { compare: vi.fn() },
}));

vi.mock("@/lib/auth/password-history", () => ({
  updatePasswordWithHistory: vi.fn(),
  PasswordReuseError: class PasswordReuseError extends Error {
    constructor() { super("You cannot reuse any of your last 3 passwords."); }
  },
}));

import { prisma } from "@/lib/db/prisma";
import { verifyToken, generateToken } from "@/lib/auth/jwt";
import bcrypt from "bcryptjs";
import { updatePasswordWithHistory, PasswordReuseError } from "@/lib/auth/password-history";
import { POST } from "@/app/api/auth/force-change-password/route";

const makeRequest = (body: object, cookie?: string) => {
  const req = new NextRequest("http://localhost/api/auth/force-change-password", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { cookie: `admin_token=${cookie}` } : {}),
    },
    body: JSON.stringify(body),
  });
  return req;
};

const activeUser = {
  id: 1,
  email: "admin@example.com",
  passwordHash: "$2b$12$hash",
  isActive: true,
  passwordChangedAt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/auth/force-change-password", () => {
  it("returns 401 when no token cookie", async () => {
    const req = makeRequest({ currentPassword: "old", newPassword: "newPass123" });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 401 when token does not have passwordExpired=true", async () => {
    vi.mocked(verifyToken).mockReturnValue({ userId: 1, username: "a@b.com", context: "ADMIN_WEB" } as any);
    const req = makeRequest(
      { currentPassword: "old", newPassword: "newPass123" },
      "some-valid-token"
    );
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 400 when current password is wrong", async () => {
    vi.mocked(verifyToken).mockReturnValue({ userId: 1, username: "a@b.com", context: "ADMIN_WEB", passwordExpired: true } as any);
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(activeUser as any);
    vi.mocked(bcrypt.compare as any).mockResolvedValue(false);

    const req = makeRequest(
      { currentPassword: "wrongPass", newPassword: "newPass123" },
      "expired-token"
    );
    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toMatch(/incorrect/i);
  });

  it("returns 400 with reuse message when PasswordReuseError is thrown", async () => {
    vi.mocked(verifyToken).mockReturnValue({ userId: 1, username: "a@b.com", context: "ADMIN_WEB", passwordExpired: true } as any);
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(activeUser as any);
    vi.mocked(bcrypt.compare as any).mockResolvedValue(true);
    vi.mocked(updatePasswordWithHistory).mockRejectedValue(new PasswordReuseError());

    const req = makeRequest(
      { currentPassword: "correctOld", newPassword: "reusedPass" },
      "expired-token"
    );
    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toMatch(/last 3/i);
  });

  it("returns 200 and sets fresh cookie on success", async () => {
    vi.mocked(verifyToken).mockReturnValue({ userId: 1, username: "a@b.com", context: "ADMIN_WEB", passwordExpired: true } as any);
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(activeUser as any);
    vi.mocked(bcrypt.compare as any).mockResolvedValue(true);
    vi.mocked(updatePasswordWithHistory).mockResolvedValue(undefined);

    const req = makeRequest(
      { currentPassword: "correctOld", newPassword: "newSecure123" },
      "expired-token"
    );
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(generateToken).toHaveBeenCalledWith(
      expect.objectContaining({ passwordExpired: false })
    );
    const setCookie = res.headers.get("set-cookie");
    expect(setCookie).toContain("admin_token=fresh-token");
  });
});
