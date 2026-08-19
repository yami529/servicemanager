import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    adminWebUser: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    branchLocation: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("@/lib/graphql/auth-guard", () => ({
  requireAdminPermission: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn().mockResolvedValue({ approvalRequired: false }),
}));

import { prisma } from "@/lib/db/prisma";
import { adminWebUserResolvers } from "@/lib/graphql/schema/resolvers/adminWebUser";
import { branchLocationResolvers } from "@/lib/graphql/schema/resolvers/branchLocation";

const ctx = { user: { id: "1" }, loaders: {} } as any;

const fakeBranches = [
  { id: "branch-1", name: "HQ Branch" },
  { id: "branch-2", name: "City Branch" },
];

const fakeUser = { id: 42, email: "admin@example.com", name: "Alice", branches: fakeBranches };
const fakeBranch = { id: "branch-1", name: "HQ Branch", admins: [fakeUser] };

describe("setAdminUserBranches", () => {
  beforeEach(() => vi.clearAllMocks());

  it("replaces all branch assignments for a user", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(fakeUser as any);
    vi.mocked(prisma.adminWebUser.update).mockResolvedValue(fakeUser as any);

    const result = await (adminWebUserResolvers.Mutation as any).setAdminUserBranches(
      undefined,
      { userId: "42", branchIds: ["branch-1", "branch-2"] },
      ctx
    );

    expect(prisma.adminWebUser.update).toHaveBeenCalledWith({
      where: { id: 42 },
      data: { branches: { set: [{ id: "branch-1" }, { id: "branch-2" }] } },
      include: { branches: true },
    });
    expect(result).toEqual(fakeUser);
  });

  it("clears all branches when branchIds is empty", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(fakeUser as any);
    vi.mocked(prisma.adminWebUser.update).mockResolvedValue({ ...fakeUser, branches: [] } as any);

    await (adminWebUserResolvers.Mutation as any).setAdminUserBranches(
      undefined,
      { userId: "42", branchIds: [] },
      ctx
    );

    expect(prisma.adminWebUser.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { branches: { set: [] } } })
    );
  });

  it("throws NOT_FOUND when user does not exist", async () => {
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(null);

    await expect(
      (adminWebUserResolvers.Mutation as any).setAdminUserBranches(
        undefined,
        { userId: "999", branchIds: [] },
        ctx
      )
    ).rejects.toThrow("Admin user not found");
  });
});

describe("addUserToBranch", () => {
  beforeEach(() => vi.clearAllMocks());

  it("connects a user to a branch", async () => {
    vi.mocked(prisma.branchLocation.findUnique).mockResolvedValue(fakeBranch as any);
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(fakeUser as any);
    vi.mocked(prisma.branchLocation.update).mockResolvedValue(fakeBranch as any);

    const result = await (branchLocationResolvers.Mutation as any).addUserToBranch(
      undefined,
      { branchId: "branch-1", userId: "42" },
      ctx
    );

    expect(prisma.branchLocation.update).toHaveBeenCalledWith({
      where: { id: "branch-1" },
      data: { admins: { connect: { id: 42 } } },
      include: { admins: true },
    });
    expect(result).toEqual(fakeBranch);
  });

  it("throws NOT_FOUND when branch does not exist", async () => {
    vi.mocked(prisma.branchLocation.findUnique).mockResolvedValue(null);

    await expect(
      (branchLocationResolvers.Mutation as any).addUserToBranch(
        undefined,
        { branchId: "nonexistent", userId: "42" },
        ctx
      )
    ).rejects.toThrow("Branch location not found");
  });

  it("throws NOT_FOUND when user does not exist", async () => {
    vi.mocked(prisma.branchLocation.findUnique).mockResolvedValue(fakeBranch as any);
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(null);

    await expect(
      (branchLocationResolvers.Mutation as any).addUserToBranch(
        undefined,
        { branchId: "branch-1", userId: "999" },
        ctx
      )
    ).rejects.toThrow("Admin user not found");
  });
});
