// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    role: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    rolePermission: {
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn((cb: any) =>
      cb({ role: { update: vi.fn() }, rolePermission: { deleteMany: vi.fn() } })
    ),
  },
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn(),
}));

vi.mock("@/lib/approval/check-lock", () => ({
  assertEntityNotLocked: vi.fn(),
}));

vi.mock("@/lib/dashboard/widgets-cache", () => ({
  invalidateDashboardWidgetsCacheForRole: vi.fn(),
  getUserDashboardWidgets: vi.fn(),
}));

vi.mock("@/lib/audit", () => ({
  auditLogger: { log: vi.fn() },
  AuditEventType: { ROLE_CREATED: "ROLE_CREATED", ROLE_UPDATED: "ROLE_UPDATED" },
  AuditStatus: { SUCCESS: "SUCCESS" },
  AuditUserType: { ADMIN: "ADMIN" },
}));

vi.mock("@/lib/auth/acl", () => ({
  getUserPermissions: vi.fn(),
  checkPermission: vi.fn(),
}));

import { roleResolvers } from "@/lib/graphql/schema/resolvers/role";
import { prisma } from "@/lib/db/prisma";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import {
  invalidateDashboardWidgetsCacheForRole,
  getUserDashboardWidgets,
} from "@/lib/dashboard/widgets-cache";

const mockContext = {
  adminUserId: 1,
  adminUser: { name: "Test Admin", email: "admin@fdh.bank" },
} as any;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(checkApprovalRequired).mockResolvedValue({ approvalRequired: false });
});

describe("roleResolvers.Mutation.createRole", () => {
  it("rejects an unknown dashboard widget key before checking approval", async () => {
    await expect(
      roleResolvers.Mutation.createRole(
        null,
        { input: { name: "Teller", permissionIds: [], enabledDashboardWidgets: ["notARealWidget"] } },
        mockContext
      )
    ).rejects.toThrow(/notARealWidget/);

    expect(checkApprovalRequired).not.toHaveBeenCalled();
  });

  it("persists enabledDashboardWidgets when creating a role", async () => {
    vi.mocked(prisma.role.findUnique as any).mockResolvedValue(null);
    vi.mocked(prisma.role.create as any).mockResolvedValue({
      id: 1,
      name: "Teller",
      enabledDashboardWidgets: ["activeSessions"],
      permissions: [],
    });

    await roleResolvers.Mutation.createRole(
      null,
      { input: { name: "Teller", permissionIds: [], enabledDashboardWidgets: ["activeSessions"] } },
      mockContext
    );

    expect(prisma.role.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ enabledDashboardWidgets: ["activeSessions"] }),
      })
    );
  });

  it("defaults to an empty array when enabledDashboardWidgets is omitted", async () => {
    vi.mocked(prisma.role.findUnique as any).mockResolvedValue(null);
    vi.mocked(prisma.role.create as any).mockResolvedValue({
      id: 1,
      name: "Teller",
      enabledDashboardWidgets: [],
      permissions: [],
    });

    await roleResolvers.Mutation.createRole(
      null,
      { input: { name: "Teller", permissionIds: [] } },
      mockContext
    );

    expect(prisma.role.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ enabledDashboardWidgets: [] }),
      })
    );
  });
});

describe("roleResolvers.Mutation.updateRole", () => {
  it("rejects an unknown dashboard widget key before checking approval", async () => {
    await expect(
      roleResolvers.Mutation.updateRole(
        null,
        { id: "1", input: { enabledDashboardWidgets: ["notARealWidget"] } },
        mockContext
      )
    ).rejects.toThrow(/notARealWidget/);

    expect(checkApprovalRequired).not.toHaveBeenCalled();
  });

  it("persists enabledDashboardWidgets and invalidates the cache after the transaction commits", async () => {
    vi.mocked(prisma.role.findUnique as any).mockResolvedValue({ id: 1, name: "Teller" });
    const updateMock = vi.fn().mockResolvedValue({
      id: 1,
      name: "Teller",
      enabledDashboardWidgets: ["activeSessions", "totalAccounts"],
      permissions: [],
    });
    vi.mocked(prisma.$transaction as any).mockImplementation((cb: any) =>
      cb({ role: { update: updateMock }, rolePermission: { deleteMany: vi.fn() } })
    );

    await roleResolvers.Mutation.updateRole(
      null,
      { id: "1", input: { enabledDashboardWidgets: ["activeSessions", "totalAccounts"] } },
      mockContext
    );

    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          enabledDashboardWidgets: ["activeSessions", "totalAccounts"],
        }),
      })
    );
    expect(invalidateDashboardWidgetsCacheForRole).toHaveBeenCalledWith(1);
  });

  it("does not touch enabledDashboardWidgets when the field is omitted from input", async () => {
    vi.mocked(prisma.role.findUnique as any).mockResolvedValue({ id: 1, name: "Teller" });
    const updateMock = vi.fn().mockResolvedValue({ id: 1, name: "Renamed", permissions: [] });
    vi.mocked(prisma.$transaction as any).mockImplementation((cb: any) =>
      cb({ role: { update: updateMock }, rolePermission: { deleteMany: vi.fn() } })
    );

    await roleResolvers.Mutation.updateRole(
      null,
      { id: "1", input: { name: "Renamed" } },
      mockContext
    );

    const dataArg = updateMock.mock.calls[0][0].data;
    expect(dataArg).not.toHaveProperty("enabledDashboardWidgets");
  });
});

describe("roleResolvers.Query.myDashboardWidgets", () => {
  it("returns the cached widgets for the current admin", async () => {
    vi.mocked(getUserDashboardWidgets).mockResolvedValue(["activeSessions"]);

    const result = await roleResolvers.Query.myDashboardWidgets(null, {}, mockContext);

    expect(result).toEqual(["activeSessions"]);
    expect(getUserDashboardWidgets).toHaveBeenCalledWith(1);
  });
});
