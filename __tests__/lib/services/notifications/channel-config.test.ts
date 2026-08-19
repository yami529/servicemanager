// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NotificationType } from "@prisma/client";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    notificationChannelConfig: { findUnique: vi.fn() },
  },
}));

import { prisma } from "@/lib/db/prisma";
import { getNotificationChannelConfig } from "@/lib/services/notifications/channel-config";

beforeEach(() => vi.clearAllMocks());

describe("getNotificationChannelConfig", () => {
  it("returns the stored config when a row exists", async () => {
    (prisma.notificationChannelConfig.findUnique as any).mockResolvedValue({
      pushEnabled: true,
      smsEnabled: false,
      emailEnabled: true,
    });

    const result = await getNotificationChannelConfig(NotificationType.TRANSACTION_COMPLETE);

    expect(result).toEqual({ pushEnabled: true, smsEnabled: false, emailEnabled: true });
    expect(prisma.notificationChannelConfig.findUnique).toHaveBeenCalledWith({
      where: { notificationType: NotificationType.TRANSACTION_COMPLETE },
    });
  });

  it("returns all-true defaults when no row exists", async () => {
    (prisma.notificationChannelConfig.findUnique as any).mockResolvedValue(null);

    const result = await getNotificationChannelConfig(NotificationType.PROMOTION);

    expect(result).toEqual({ pushEnabled: true, smsEnabled: true, emailEnabled: true });
  });
});
