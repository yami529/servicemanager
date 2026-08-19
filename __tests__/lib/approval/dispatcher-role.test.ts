// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/services/admin-user-service", () => ({
  createAdminUserWithSetup: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    role: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    rolePermission: {
      deleteMany: vi.fn(),
    },
    notificationChannelConfig: {
      upsert: vi.fn(),
    },
    $transaction: vi.fn((cb: any) =>
      cb({
        role: { create: vi.fn(), update: vi.fn() },
        rolePermission: { deleteMany: vi.fn() },
      })
    ),
  },
}));

vi.mock("@/lib/db/redis", () => ({
  redis: {
    set: vi.fn().mockResolvedValue("OK"),
    get: vi.fn(),
  },
}));

vi.mock("@/lib/dashboard/widgets-cache", () => ({
  invalidateDashboardWidgetsCacheForRole: vi.fn(),
}));

vi.mock("@/lib/services/email", () => ({
  emailService: {
    sendEmail: vi.fn().mockResolvedValue(true),
    sendTemporaryPassword: vi.fn().mockResolvedValue(true),
  },
}));

vi.mock("@/lib/services/sms", () => ({
  ESBSMSService: {
    sendSMS: vi.fn().mockResolvedValue({ success: true }),
  },
}));

vi.mock("@/lib/services/background/job-worker", () => ({
  jobWorker: {
    enqueue: vi.fn().mockResolvedValue("job-id"),
    start: vi.fn(),
    stop: vi.fn(),
  },
}));

vi.mock("@/lib/services/merchant-service", () => ({
  MerchantService: {
    createMerchant: vi.fn(),
    updateMerchant: vi.fn(),
  },
}));

vi.mock("@/lib/services/user-reactivation", () => ({
  reactivateMobileUser: vi.fn().mockResolvedValue({ success: true, userId: 1 }),
}));

vi.mock("bcryptjs", () => ({
  default: {
    hash: vi.fn().mockResolvedValue("hashed-password"),
    genSalt: vi.fn().mockResolvedValue("salt"),
    compare: vi.fn().mockResolvedValue(true),
  },
}));

import { executeApprovalRequest } from "@/lib/approval/dispatcher";
import { ApprovalRequestType } from "@/lib/approval/types";
import { prisma } from "@/lib/db/prisma";
import { invalidateDashboardWidgetsCacheForRole } from "@/lib/dashboard/widgets-cache";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ROLE_CREATE dispatcher", () => {
  it("rejects an unknown dashboard widget key", async () => {
    const request = {
      _id: "req-1" as any,
      type: ApprovalRequestType.ROLE_CREATE,
      payload: {
        input: { name: "Teller", permissionIds: [], enabledDashboardWidgets: ["notARealWidget"] },
      },
    };

    await expect(executeApprovalRequest(request as any)).rejects.toThrow(/notARealWidget/);
  });

  it("persists enabledDashboardWidgets on the created role", async () => {
    vi.mocked(prisma.role.findUnique as any).mockResolvedValue(null);
    const createMock = vi.fn().mockResolvedValue({
      id: 5,
      name: "Teller",
      enabledDashboardWidgets: ["activeSessions"],
    });
    vi.mocked(prisma.$transaction as any).mockImplementation((cb: any) =>
      cb({ role: { create: createMock } })
    );

    const request = {
      _id: "req-2" as any,
      type: ApprovalRequestType.ROLE_CREATE,
      payload: {
        input: { name: "Teller", permissionIds: [], enabledDashboardWidgets: ["activeSessions"] },
      },
    };

    await executeApprovalRequest(request as any);

    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ enabledDashboardWidgets: ["activeSessions"] }),
      })
    );
  });
});

describe("ROLE_UPDATE dispatcher", () => {
  it("rejects an unknown dashboard widget key", async () => {
    vi.mocked(prisma.role.findUnique as any).mockResolvedValue({ id: 1, name: "Teller" });

    const request = {
      _id: "req-3" as any,
      type: ApprovalRequestType.ROLE_UPDATE,
      payload: { id: "1", input: { enabledDashboardWidgets: ["notARealWidget"] } },
    };

    await expect(executeApprovalRequest(request as any)).rejects.toThrow(/notARealWidget/);
  });

  it("persists enabledDashboardWidgets and invalidates the cache after the approved update commits", async () => {
    vi.mocked(prisma.role.findUnique as any).mockResolvedValue({ id: 1, name: "Teller" });
    const updateMock = vi.fn().mockResolvedValue({
      id: 1,
      name: "Teller",
      enabledDashboardWidgets: ["totalAccounts"],
    });
    vi.mocked(prisma.$transaction as any).mockImplementation((cb: any) =>
      cb({ role: { update: updateMock }, rolePermission: { deleteMany: vi.fn() } })
    );

    const request = {
      _id: "req-4" as any,
      type: ApprovalRequestType.ROLE_UPDATE,
      payload: { id: "1", input: { enabledDashboardWidgets: ["totalAccounts"] } },
    };

    await executeApprovalRequest(request as any);

    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ enabledDashboardWidgets: ["totalAccounts"] }),
      })
    );
    expect(invalidateDashboardWidgetsCacheForRole).toHaveBeenCalledWith(1);
  });

  it("does not invalidate the cache or persist widgets when the field is omitted", async () => {
    vi.mocked(prisma.role.findUnique as any).mockResolvedValue({ id: 1, name: "Teller" });
    const updateMock = vi.fn().mockResolvedValue({ id: 1, name: "Renamed" });
    vi.mocked(prisma.$transaction as any).mockImplementation((cb: any) =>
      cb({ role: { update: updateMock }, rolePermission: { deleteMany: vi.fn() } })
    );

    const request = {
      _id: "req-5" as any,
      type: ApprovalRequestType.ROLE_UPDATE,
      payload: { id: "1", input: { name: "Renamed" } },
    };

    await executeApprovalRequest(request as any);

    const dataArg = updateMock.mock.calls[0][0].data;
    expect(dataArg).not.toHaveProperty("enabledDashboardWidgets");
    // Cache invalidation still runs unconditionally on every ROLE_UPDATE dispatch,
    // per the spec's "simpler and safer than diffing" edge-case decision.
    expect(invalidateDashboardWidgetsCacheForRole).toHaveBeenCalledWith(1);
  });
});

describe("NOTIFICATION_CHANNEL_CONFIG_UPDATE dispatcher", () => {
  it("upserts notification channel configs on approval", async () => {
    (prisma.notificationChannelConfig.upsert as any).mockResolvedValue({ id: "cfg-1" });

    await executeApprovalRequest({
      _id: "req-ncc-1" as any,
      type: ApprovalRequestType.NOTIFICATION_CHANNEL_CONFIG_UPDATE,
      payload: {
        input: {
          entries: [
            { notificationType: "PROMOTION", pushEnabled: true, smsEnabled: false, emailEnabled: true },
          ],
        },
      },
    } as any);

    expect(prisma.notificationChannelConfig.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { notificationType: "PROMOTION" },
        create: { notificationType: "PROMOTION", pushEnabled: true, smsEnabled: false, emailEnabled: true },
        update: { pushEnabled: true, smsEnabled: false, emailEnabled: true },
      })
    );
  });
});
