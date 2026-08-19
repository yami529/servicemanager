// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";
import { createAdminUserWithSetup } from "@/lib/services/admin-user-service";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    adminWebUser: {
      findUnique: vi.fn(),
      create: vi.fn(),
      delete: vi.fn(),
    },
    adminWebPasswordResetToken: {
      create: vi.fn(),
      delete: vi.fn(),
    },
  },
}));

vi.mock("@/lib/services/email", () => ({
  emailService: {
    sendEmail: vi.fn(),
  },
}));

import { prisma } from "@/lib/db/prisma";
import { emailService } from "@/lib/services/email";

const input = {
  email: "new.admin@fdh.bank",
  name: "New Admin",
  roleId: 2,
};

const createdUser = {
  id: 1,
  email: "new.admin@fdh.bank",
  name: "New Admin",
  isActive: false,
  createdAt: new Date("2024-01-01T00:00:00.000Z"),
  updatedAt: new Date("2024-01-01T00:00:00.000Z"),
  failedLoginAttempts: 0,
  lockedAt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("createAdminUserWithSetup", () => {
  it("creates user, generates token, sends welcome email and returns success", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.adminWebUser.create).mockResolvedValue(createdUser as any);
    vi.mocked(prisma.adminWebPasswordResetToken.create).mockResolvedValue({ id: 1 } as any);
    vi.mocked(emailService.sendEmail).mockResolvedValue(true);

    const result = await createAdminUserWithSetup(input);

    expect(prisma.adminWebUser.findUnique).toHaveBeenCalledWith({
      where: { email: input.email.toLowerCase() },
    });
    expect(prisma.adminWebUser.create).toHaveBeenCalledWith({
      data: {
        email: input.email.toLowerCase(),
        name: input.name,
        passwordHash: "",
        isActive: false,
        roleId: input.roleId,
      },
    });
    expect(prisma.adminWebPasswordResetToken.create).toHaveBeenCalledWith({
      data: {
        token: expect.any(String),
        userId: createdUser.id,
        expiresAt: expect.any(Date),
      },
    });
    expect(emailService.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: input.email,
        subject: "Welcome to FDH Bank Admin Panel",
        text: expect.stringContaining("/setup-password?token="),
      })
    );

    const callArgs = vi.mocked(emailService.sendEmail).mock.calls[0][0];
    const setupUrlMatch = (callArgs.text as string).match(/token=([a-f0-9]+)/);
    expect(setupUrlMatch).toBeTruthy();

    expect(result).toEqual({
      success: true,
      message: "Admin user created successfully. Setup link sent via email.",
      emailSent: true,
      user: {
        id: createdUser.id,
        email: createdUser.email,
        name: createdUser.name,
        isActive: createdUser.isActive,
        createdAt: createdUser.createdAt,
        updatedAt: createdUser.updatedAt,
        failedLoginAttempts: createdUser.failedLoginAttempts,
        lockedAt: createdUser.lockedAt,
      },
    });
  });

  it("throws when a user with the email already exists", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue({ id: 99 } as any);

    await expect(createAdminUserWithSetup(input)).rejects.toThrow(
      "User with this email already exists"
    );

    expect(prisma.adminWebUser.create).not.toHaveBeenCalled();
    expect(emailService.sendEmail).not.toHaveBeenCalled();
  });

  it("deletes token and user when welcome email fails", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.adminWebUser.create).mockResolvedValue(createdUser as any);
    vi.mocked(prisma.adminWebPasswordResetToken.create).mockResolvedValue({ id: 1 } as any);
    vi.mocked(emailService.sendEmail).mockRejectedValue(new Error("SMTP failure"));

    const result = await createAdminUserWithSetup(input);

    expect(emailService.sendEmail).toHaveBeenCalled();
    expect(prisma.adminWebPasswordResetToken.delete).toHaveBeenCalledWith({
      where: { token: expect.any(String) },
    });
    expect(prisma.adminWebUser.delete).toHaveBeenCalledWith({
      where: { id: createdUser.id },
    });
    expect(result).toEqual({
      success: false,
      message: "Failed to send setup email: SMTP failure. Please try again.",
      emailSent: false,
      user: null,
    });
  });
});
