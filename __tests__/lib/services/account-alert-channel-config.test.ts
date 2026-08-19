// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    accountAlertSettings: { findFirst: vi.fn() },
    mobileUser: { findUnique: vi.fn() },
    accountAlert: { create: vi.fn(), update: vi.fn() },
    suspiciousActivityLog: { create: vi.fn() },
    mobileDevice: { findFirst: vi.fn() },
  },
}));

vi.mock("@/lib/services/notifications/channel-config", () => ({
  getNotificationChannelConfig: vi.fn(),
}));

vi.mock("@/lib/services/push-notification", () => ({
  PushNotificationService: {
    sendAccountAlert: vi.fn().mockResolvedValue({ success: true }),
    sendLoginAlert: vi.fn().mockResolvedValue({ success: true }),
  },
}));

vi.mock("@/lib/services/sms", () => ({
  ESBSMSService: {
    sendAccountAlert: vi.fn().mockResolvedValue({ success: true }),
    sendSMS: vi.fn().mockResolvedValue({ success: true }),
  },
}));

vi.mock("@/lib/services/email", () => ({
  emailService: {
    sendTransactionNotification: vi.fn().mockResolvedValue(true),
    sendEmail: vi.fn().mockResolvedValue(true),
  },
}));

import { prisma } from "@/lib/db/prisma";
import { AccountAlertService } from "@/lib/services/account-alert";
import { getNotificationChannelConfig } from "@/lib/services/notifications/channel-config";
import { PushNotificationService } from "@/lib/services/push-notification";
import { ESBSMSService } from "@/lib/services/sms";
import { emailService } from "@/lib/services/email";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getNotificationChannelConfig).mockResolvedValue({
    pushEnabled: true,
    smsEnabled: true,
    emailEnabled: true,
  });
});

describe("triggerAlert channel gating", () => {
  it("skips SMS and Email for SUSPICIOUS_ACTIVITY when admin config disables them", async () => {
    vi.mocked(prisma.accountAlertSettings.findFirst).mockResolvedValue({
      suspiciousActivityChannels: ["PUSH", "SMS", "EMAIL"],
      alertUnusualLocation: true,
      alertMultipleFailedAttempts: true,
      alertNewDeviceTransaction: true,
    } as any);
    vi.mocked(prisma.mobileUser.findUnique).mockResolvedValue({
      smsNotifications: true,
      emailNotifications: true,
      pushNotifications: true,
      phoneNumber: "265991234567",
    } as any);
    vi.mocked(prisma.accountAlert.create).mockResolvedValue({ id: "alert-1" } as any);
    vi.mocked(prisma.suspiciousActivityLog.create).mockResolvedValue({ id: "log-1" } as any);
    vi.mocked(getNotificationChannelConfig).mockResolvedValue({
      pushEnabled: true,
      smsEnabled: false,
      emailEnabled: false,
    });

    await AccountAlertService.triggerSuspiciousActivityAlert(
      1,
      "ACC-12345",
      "Unusual location",
      {},
      80
    );

    expect(prisma.accountAlert.create).toHaveBeenCalledTimes(1);
    expect(prisma.accountAlert.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ channelsSent: ["PUSH"] }) })
    );
    expect(PushNotificationService.sendAccountAlert).toHaveBeenCalledTimes(1);
    expect(ESBSMSService.sendAccountAlert).not.toHaveBeenCalled();
    expect(emailService.sendTransactionNotification).not.toHaveBeenCalled();
  });
});

describe("triggerLoginAlert channel gating", () => {
  it("skips SMS and Email for login alerts when admin config disables them", async () => {
    vi.mocked(prisma.accountAlertSettings.findFirst).mockResolvedValue({
      loginAlertMode: "ALWAYS",
      loginAlertChannels: ["PUSH", "SMS", "EMAIL"],
    } as any);
    vi.mocked(prisma.mobileUser.findUnique).mockResolvedValue({
      smsNotifications: true,
      emailNotifications: true,
      pushNotifications: true,
      phoneNumber: "265991234567",
      username: "jdoe",
      profile: { email: "jdoe@example.com" },
    } as any);
    vi.mocked(prisma.accountAlert.create).mockResolvedValue({ id: "alert-2" } as any);
    vi.mocked(getNotificationChannelConfig).mockResolvedValue({
      pushEnabled: true,
      smsEnabled: false,
      emailEnabled: false,
    });

    await AccountAlertService.triggerLoginAlert(1, "iPhone", "dev-1");

    expect(prisma.accountAlert.create).toHaveBeenCalledTimes(1);
    expect(prisma.accountAlert.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ channelsSent: ["PUSH"] }) })
    );
    expect(PushNotificationService.sendLoginAlert).toHaveBeenCalledTimes(1);
    expect(ESBSMSService.sendSMS).not.toHaveBeenCalled();
    expect(emailService.sendEmail).not.toHaveBeenCalled();
  });
});
