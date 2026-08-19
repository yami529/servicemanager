import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock Prisma
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    adminWebUser: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
}));

// Mock auth guard
vi.mock("@/lib/graphql/auth-guard", () => ({
  requireAdminPermission: vi.fn().mockResolvedValue(undefined),
}));

// Mock admin creation service
vi.mock("@/lib/services/admin-user-service", () => ({
  createAdminUserWithSetup: vi.fn(),
}));

// Mock approval guard
vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn().mockResolvedValue({ approvalRequired: false }),
}));

// Mock entity lock check to avoid Redis/Mongo side effects
vi.mock("@/lib/approval/check-lock", () => ({
  assertEntityNotLocked: vi.fn().mockResolvedValue(undefined),
}));

// Mock audit logger
vi.mock("@/lib/audit", () => ({
  AuditStatus: { SUCCESS: "SUCCESS" },
  AuditUserType: { ADMIN: "ADMIN" },
  AuditEventType: { ADMIN_USER_CREATED: "admin.user_created" },
  auditLogger: {
    logAdminAction: vi.fn(),
    log: vi.fn(),
  },
}));

import { prisma } from "@/lib/db/prisma";
import { adminWebUserResolvers } from "@/lib/graphql/schema/resolvers/adminWebUser";
import { createAdminUserWithSetup } from "@/lib/services/admin-user-service";
import { checkApprovalRequired } from "@/lib/approval/server-guard";

const ctx = { user: { id: "1" }, loaders: {} } as any;
const adminCtx = {
  user: { id: "1" },
  loaders: {},
  adminUserId: 1,
  adminUser: { id: 1, name: "Admin", email: "admin@fdh.bank" },
  auth: { userId: 1, username: "admin@fdh.bank" },
} as any;

describe("adminWebUsers", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns first page of users with pagination metadata", async () => {
    const fakeUsers = [
      { id: 1, email: "a@b.com", name: "Alice", isActive: true, roleId: 1, role: { id: 1, name: "Admin" }, createdAt: new Date("2024-01-01"), updatedAt: new Date("2024-01-01") },
    ];
    vi.mocked(prisma.adminWebUser.findMany).mockResolvedValue(fakeUsers as any);
    vi.mocked(prisma.adminWebUser.count).mockResolvedValue(1);

    const result = await adminWebUserResolvers.Query.adminWebUsers(
      undefined, { page: 1, pageSize: 20 }, ctx
    );

    expect(result).toEqual({
      data: [expect.objectContaining({ email: "a@b.com" })],
      pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    });
    expect(prisma.adminWebUser.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 20 })
    );
  });

  it("filters by search term on name and email", async () => {
    vi.mocked(prisma.adminWebUser.findMany).mockResolvedValue([]);
    vi.mocked(prisma.adminWebUser.count).mockResolvedValue(0);

    await adminWebUserResolvers.Query.adminWebUsers(
      undefined, { page: 1, pageSize: 20, search: "alice" }, ctx
    );

    expect(prisma.adminWebUser.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { name: { contains: "alice", mode: "insensitive" } },
            { email: { contains: "alice", mode: "insensitive" } },
          ],
        },
      })
    );
  });

  it("defaults to page 1 and pageSize 20 when args are omitted", async () => {
    vi.mocked(prisma.adminWebUser.findMany).mockResolvedValue([]);
    vi.mocked(prisma.adminWebUser.count).mockResolvedValue(0);

    const result = await adminWebUserResolvers.Query.adminWebUsers(
      undefined, {}, ctx
    );

    expect(prisma.adminWebUser.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 20 })
    );
    expect(result.pagination).toEqual({ page: 1, pageSize: 20, total: 0, totalPages: 0 });
  });

  it("calculates correct skip for page 2", async () => {
    vi.mocked(prisma.adminWebUser.findMany).mockResolvedValue([]);
    vi.mocked(prisma.adminWebUser.count).mockResolvedValue(25);

    const result = await adminWebUserResolvers.Query.adminWebUsers(
      undefined, { page: 2, pageSize: 10 }, ctx
    );

    expect(prisma.adminWebUser.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 10, take: 10 })
    );
    expect(result.pagination).toEqual({ page: 2, pageSize: 10, total: 25, totalPages: 3 });
  });
});

describe("adminWebCreateUser", () => {
  beforeEach(() => vi.clearAllMocks());

  const input = {
    email: "new.admin@fdh.bank",
    name: "New Admin",
    roleId: 2,
  };

  it("creates admin user directly when approval is not required", async () => {
    const serviceResult = {
      success: true,
      message: "Admin user created successfully. Setup link sent via email.",
      emailSent: true,
      user: {
        id: 1,
        email: input.email,
        name: input.name,
        isActive: false,
        createdAt: new Date("2024-01-01T00:00:00.000Z"),
        updatedAt: new Date("2024-01-01T00:00:00.000Z"),
        failedLoginAttempts: 0,
        lockedAt: null,
      },
    };
    vi.mocked(createAdminUserWithSetup).mockResolvedValue(serviceResult as any);

    const result = await adminWebUserResolvers.Mutation.adminWebCreateUser(
      undefined,
      { input },
      adminCtx
    );

    expect(checkApprovalRequired).toHaveBeenCalledWith(
      "ADMIN_USER_CREATE",
      { input },
      "1",
      "Admin",
      "admin@fdh.bank",
      "AdminWebUser",
      undefined
    );
    expect(createAdminUserWithSetup).toHaveBeenCalledExactlyOnceWith(input);
    expect(result).toEqual({
      success: true,
      message: "Admin user created successfully. Setup link sent via email.",
      emailSent: true,
      user: {
        id: 1,
        email: input.email,
        name: input.name,
        isActive: false,
        createdAt: "2024-01-01T00:00:00.000Z",
        updatedAt: "2024-01-01T00:00:00.000Z",
        failedLoginAttempts: 0,
        lockedAt: null,
      },
    });
  });

  it("throws APPROVAL_REQUIRED and does not create user when approval is required", async () => {
    vi.mocked(checkApprovalRequired).mockResolvedValue({
      approvalRequired: true,
      message: "This action requires 1 approval level and has been submitted for review. It will expire in 24 hours.",
      approvalRequest: { _id: { toString: () => "req-123" } },
    } as any);

    await expect(
      adminWebUserResolvers.Mutation.adminWebCreateUser(undefined, { input }, adminCtx)
    ).rejects.toThrow(
      "This action requires 1 approval level and has been submitted for review. It will expire in 24 hours."
    );

    expect(createAdminUserWithSetup).not.toHaveBeenCalled();
  });
});
