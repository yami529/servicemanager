// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/services/sms", () => ({
  ESBSMSService: {
    sendSMS: vi.fn().mockResolvedValue({ success: true }),
    buildAlertMessage: vi.fn().mockReturnValue("Alert message"),
  },
}));
vi.mock("@/lib/services/email", () => ({
  emailService: {
    sendEmail: vi.fn().mockResolvedValue(true),
    sendWelcomeWithCredentials: vi.fn().mockResolvedValue(true),
    sendTransactionNotification: vi.fn().mockResolvedValue(true),
  },
}));
vi.mock("@/lib/services/push-notification", () => ({
  PushNotificationService: { send: vi.fn().mockResolvedValue({ success: true }), sendAccountAlert: vi.fn().mockResolvedValue({ success: true }) },
}));
vi.mock("@/lib/services/notifications/channel-config", () => ({
  getNotificationChannelConfig: vi.fn(),
}));

import { notificationService } from "@/lib/services/notifications";
import { ESBSMSService } from "@/lib/services/sms";
import { emailService } from "@/lib/services/email";
import { PushNotificationService } from "@/lib/services/push-notification";
import { getNotificationChannelConfig } from "@/lib/services/notifications/channel-config";

const user = {
  id: 1,
  phoneNumber: "265991234567",
  smsNotifications: true,
  emailNotifications: true,
  pushNotifications: true,
  profile: { email: "user@example.com", firstName: "Jane", lastName: "Doe" },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getNotificationChannelConfig).mockResolvedValue({
    pushEnabled: true,
    smsEnabled: true,
    emailEnabled: true,
  });
});

describe("sendWelcome", () => {
  it("skips SMS and Email when the admin config disables them", async () => {
    vi.mocked(getNotificationChannelConfig).mockResolvedValue({
      pushEnabled: true,
      smsEnabled: false,
      emailEnabled: false,
    });

    await notificationService.sendWelcome(user);

    expect(ESBSMSService.sendSMS).not.toHaveBeenCalled();
    expect(emailService.sendWelcomeWithCredentials).not.toHaveBeenCalled();
    expect(PushNotificationService.send).toHaveBeenCalled();
  });
});

describe("sendTransactionNotification", () => {
  it("skips SMS and Email when the admin config disables them", async () => {
    vi.mocked(getNotificationChannelConfig).mockResolvedValue({
      pushEnabled: true,
      smsEnabled: false,
      emailEnabled: false,
    });

    await notificationService.sendTransactionNotification(user, {
      amount: "100",
      currency: "MWK",
      type: "CREDIT",
      reference: "REF-1",
      timestamp: new Date().toISOString(),
    });

    expect(ESBSMSService.sendSMS).not.toHaveBeenCalled();
    expect(emailService.sendTransactionNotification).not.toHaveBeenCalled();
    expect(PushNotificationService.send).toHaveBeenCalled();
  });
});

describe("sendAccountAlert", () => {
  it("skips SMS and Email when the admin config disables them", async () => {
    vi.mocked(getNotificationChannelConfig).mockResolvedValue({
      pushEnabled: true,
      smsEnabled: false,
      emailEnabled: false,
    });

    await notificationService.sendAccountAlert(user, "LOW_BALANCE", {
      amount: "100",
      currency: "MWK",
      accountNumber: "12345",
    });

    expect(ESBSMSService.sendSMS).not.toHaveBeenCalled();
    expect(emailService.sendTransactionNotification).not.toHaveBeenCalled();
    expect(PushNotificationService.sendAccountAlert).toHaveBeenCalled();
  });
});
