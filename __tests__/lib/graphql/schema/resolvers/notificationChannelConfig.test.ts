// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    notificationChannelConfig: { findMany: vi.fn(), upsert: vi.fn() },
  },
}));

vi.mock("@/lib/approval/server-guard", () => ({
  checkApprovalRequired: vi.fn().mockResolvedValue({ approvalRequired: false }),
}));

import { prisma } from "@/lib/db/prisma";
import { checkApprovalRequired } from "@/lib/approval/server-guard";
import { notificationChannelConfigResolvers } from "@/lib/graphql/schema/resolvers/notificationChannelConfig";
import { NotificationType } from "@prisma/client";

const ALL_NOTIFICATION_TYPES = Object.values(NotificationType).filter((v) => typeof v === "string");
const SECURITY_TYPES = [
  NotificationType.SECURITY_ALERT,
  NotificationType.LOGIN_ALERT,
  NotificationType.NEW_DEVICE_ATTEMPT,
  NotificationType.DEVICE_APPROVED,
  NotificationType.DEVICE_DENIED,
];

beforeEach(() => vi.clearAllMocks());

describe("notificationChannelConfigs query", () => {
  it("returns 16 rows with all-true defaults when no rows exist", async () => {
    (prisma.notificationChannelConfig.findMany as any).mockResolvedValue([]);

    const result = await notificationChannelConfigResolvers.Query.notificationChannelConfigs();

    expect(result).toHaveLength(16);
    expect(result.every((r: any) => r.pushEnabled && r.smsEnabled && r.emailEnabled)).toBe(true);
  });

  it("returns persisted values for existing rows", async () => {
    (prisma.notificationChannelConfig.findMany as any).mockResolvedValue([
      { id: "cfg-1", notificationType: NotificationType.PROMOTION, pushEnabled: true, smsEnabled: false, emailEnabled: true },
    ]);

    const result = await notificationChannelConfigResolvers.Query.notificationChannelConfigs();
    const promo = result.find((r: any) => r.notificationType === "PROMOTION");

    expect(promo!.smsEnabled).toBe(false);
  });
});

describe("updateNotificationChannelConfigs mutation", () => {
  it("throws APPROVAL_REQUIRED and does not upsert when approval is required", async () => {
    (checkApprovalRequired as any).mockResolvedValueOnce({
      approvalRequired: true,
      message: "Approval required",
      approvalRequest: { _id: "req-1" },
    });

    await expect(
      notificationChannelConfigResolvers.Mutation.updateNotificationChannelConfigs(
        undefined,
        { input: { entries: [{ notificationType: "PROMOTION", pushEnabled: false, smsEnabled: true, emailEnabled: true }] } },
        { adminUserId: 1, adminUser: { name: "Admin", email: "admin@test.com" } } as any
      )
    ).rejects.toThrow("Approval required");

    expect(prisma.notificationChannelConfig.upsert).not.toHaveBeenCalled();
  });

  it("upserts when approval is not required", async () => {
    (prisma.notificationChannelConfig.upsert as any).mockResolvedValue({ id: "cfg-1" });

    const result = await notificationChannelConfigResolvers.Mutation.updateNotificationChannelConfigs(
      undefined,
      { input: { entries: [{ notificationType: "PROMOTION", pushEnabled: false, smsEnabled: true, emailEnabled: true }] } },
      { adminUserId: 1, adminUser: { name: "Admin", email: "admin@test.com" } } as any
    );

    expect(result.success).toBe(true);
    expect(prisma.notificationChannelConfig.upsert).toHaveBeenCalledTimes(1);
  });

  it.each(SECURITY_TYPES)(
    "rejects %s with all channels disabled before calling checkApprovalRequired",
    async (type) => {
      (checkApprovalRequired as any).mockRejectedValue(new Error("should not be called"));

      await expect(
        notificationChannelConfigResolvers.Mutation.updateNotificationChannelConfigs(
          undefined,
          { input: { entries: [{ notificationType: type, pushEnabled: false, smsEnabled: false, emailEnabled: false }] } },
          { adminUserId: 1, adminUser: { name: "Admin", email: "admin@test.com" } } as any
        )
      ).rejects.toMatchObject({ extensions: { code: "BAD_USER_INPUT" } });

      expect(checkApprovalRequired).not.toHaveBeenCalled();
    }
  );
});
