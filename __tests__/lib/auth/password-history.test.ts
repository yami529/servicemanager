import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    adminWebUser: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    adminWebPasswordHistory: {
      findMany: vi.fn(),
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("bcryptjs", () => ({
  default: {
    compare: vi.fn(),
    hash: vi.fn(),
  },
}));

import { prisma } from "@/lib/db/prisma";
import bcrypt from "bcryptjs";
import { updatePasswordWithHistory, PasswordReuseError } from "@/lib/auth/password-history";

const userId = 1;
const currentHash = "$2b$12$currentHash";
const newPassword = "newSecurePass123";
const newHash = "$2b$12$newHash";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => fn(prisma));
});

describe("updatePasswordWithHistory", () => {
  it("hashes and saves new password when no reuse", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue({
      id: userId,
      passwordHash: currentHash,
    } as any);
    vi.mocked(prisma.adminWebPasswordHistory.findMany)
      .mockResolvedValueOnce([]) // history check
      .mockResolvedValueOnce([]); // prune check
    vi.mocked(bcrypt.compare as any).mockResolvedValue(false);
    vi.mocked(bcrypt.hash as any).mockResolvedValue(newHash);
    vi.mocked(prisma.adminWebPasswordHistory.create).mockResolvedValue({} as any);
    vi.mocked(prisma.adminWebUser.update).mockResolvedValue({} as any);

    await updatePasswordWithHistory(userId, newPassword);

    expect(bcrypt.hash).toHaveBeenCalledWith(newPassword, 12);
    expect(prisma.adminWebPasswordHistory.create).toHaveBeenCalledWith({
      data: { userId, passwordHash: currentHash },
    });
    expect(prisma.adminWebUser.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: expect.objectContaining({ passwordHash: newHash }),
    });
  });

  it("throws PasswordReuseError when new password matches current hash", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue({
      id: userId,
      passwordHash: currentHash,
    } as any);
    vi.mocked(prisma.adminWebPasswordHistory.findMany).mockResolvedValueOnce([]);
    vi.mocked(bcrypt.compare as any).mockResolvedValue(true); // matches current

    await expect(updatePasswordWithHistory(userId, newPassword)).rejects.toThrow(
      PasswordReuseError
    );
    expect(prisma.adminWebUser.update).not.toHaveBeenCalled();
  });

  it("throws PasswordReuseError when new password matches a history entry", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue({
      id: userId,
      passwordHash: currentHash,
    } as any);
    vi.mocked(prisma.adminWebPasswordHistory.findMany).mockResolvedValueOnce([
      { passwordHash: "$2b$12$old1" },
      { passwordHash: "$2b$12$old2" },
    ] as any);
    vi.mocked(bcrypt.compare as any)
      .mockResolvedValueOnce(false) // current hash: no match
      .mockResolvedValueOnce(false) // old1: no match
      .mockResolvedValueOnce(true); // old2: match

    await expect(updatePasswordWithHistory(userId, newPassword)).rejects.toThrow(
      PasswordReuseError
    );
  });

  it("sets passwordChangedAt to now when saving", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue({
      id: userId,
      passwordHash: currentHash,
    } as any);
    vi.mocked(prisma.adminWebPasswordHistory.findMany)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    vi.mocked(bcrypt.compare as any).mockResolvedValue(false);
    vi.mocked(bcrypt.hash as any).mockResolvedValue(newHash);
    vi.mocked(prisma.adminWebPasswordHistory.create).mockResolvedValue({} as any);
    vi.mocked(prisma.adminWebUser.update).mockResolvedValue({} as any);

    await updatePasswordWithHistory(userId, newPassword);

    const updateCall = vi.mocked(prisma.adminWebUser.update).mock.calls[0][0];
    const savedAt = updateCall.data.passwordChangedAt as Date;
    expect(savedAt).toBeInstanceOf(Date);
    expect(savedAt.getTime()).toBeLessThanOrEqual(Date.now() + 5000);
  });

  it("prunes history beyond 3 entries", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue({
      id: userId,
      passwordHash: currentHash,
    } as any);
    vi.mocked(prisma.adminWebPasswordHistory.findMany)
      .mockResolvedValueOnce([]) // history check (empty)
      .mockResolvedValueOnce([{ id: 99 }, { id: 100 }] as any); // prune: 2 old rows
    vi.mocked(bcrypt.compare as any).mockResolvedValue(false);
    vi.mocked(bcrypt.hash as any).mockResolvedValue(newHash);
    vi.mocked(prisma.adminWebPasswordHistory.create).mockResolvedValue({} as any);
    vi.mocked(prisma.adminWebUser.update).mockResolvedValue({} as any);
    vi.mocked(prisma.adminWebPasswordHistory.deleteMany).mockResolvedValue({ count: 2 } as any);

    await updatePasswordWithHistory(userId, newPassword);

    expect(prisma.adminWebPasswordHistory.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: [99, 100] } },
    });
  });

  it("throws if user not found", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(null);

    await expect(updatePasswordWithHistory(userId, newPassword)).rejects.toThrow("User not found");
  });

  it("sets password for first-time setup without an existing password hash", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue({
      id: userId,
      passwordHash: "",
    } as any);
    vi.mocked(prisma.adminWebPasswordHistory.findMany).mockResolvedValue([]);
    vi.mocked(bcrypt.compare as any).mockResolvedValue(false);
    vi.mocked(bcrypt.hash as any).mockResolvedValue(newHash);
    vi.mocked(prisma.adminWebPasswordHistory.create).mockResolvedValue({} as any);
    vi.mocked(prisma.adminWebUser.update).mockResolvedValue({} as any);

    await updatePasswordWithHistory(userId, newPassword);

    expect(bcrypt.hash).toHaveBeenCalledWith(newPassword, 12);
    expect(prisma.adminWebPasswordHistory.create).not.toHaveBeenCalled();
    expect(prisma.adminWebUser.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: expect.objectContaining({ passwordHash: newHash }),
    });
  });
});
