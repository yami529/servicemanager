// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    emailLog: { create: vi.fn(), update: vi.fn() },
  },
}));

vi.mock("@/lib/services/configuration-service", () => ({
  ConfigurationService: {
    getEmailProvider: vi.fn().mockResolvedValue("resend"),
    getEmailConfig: vi.fn().mockResolvedValue({ api_key: "test-resend-key" }),
    getSmtpFrom: vi.fn().mockResolvedValue("noreply@example.com"),
  },
}));

vi.mock("resend", () => {
  const sendMock = vi.fn();

  function ResendMock() {
    return {
      emails: {
        send: sendMock,
      },
    };
  }

  return {
    __sendMock: sendMock,
    Resend: ResendMock as any,
  };
});

import { prisma } from "@/lib/db/prisma";
import { EmailService } from "@/lib/services/email";
import { Resend } from "resend";

const resendSendMock = (new (Resend as any)("test-key")).emails.send as ReturnType<
  typeof vi.fn
>;

const emailService = new EmailService();

beforeEach(() => {
  vi.clearAllMocks();
});

describe("EmailService.sendEmail logging", () => {
  it("creates a ready EmailLog before attempting delivery", async () => {
    vi.mocked(prisma.emailLog.create as any).mockResolvedValue({ id: 1, details: null });
    vi.mocked(resendSendMock).mockResolvedValue({ data: { id: "msg-1" }, error: null });

    await emailService.sendEmail({ to: "a@b.com", subject: "Hi", text: "Body" });

    expect(prisma.emailLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          to: "a@b.com",
          subject: "Hi",
          status: "ready",
          details: expect.objectContaining({ provider: "resend" }),
        }),
      })
    );
  });

  it("updates EmailLog to sent on success", async () => {
    vi.mocked(prisma.emailLog.create as any).mockResolvedValue({
      id: 7,
      details: { provider: "resend" },
    });
    vi.mocked(resendSendMock).mockResolvedValue({ data: { id: "msg-7" }, error: null });

    const result = await emailService.sendEmail({ to: "a@b.com", subject: "Hi", text: "Body" });

    expect(result).toBe(true);
    expect(prisma.emailLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 7 },
        data: expect.objectContaining({
          status: "sent",
          sentAt: expect.any(Date),
          attemptCount: 1,
          details: expect.objectContaining({ providerResponseId: "msg-7" }),
        }),
      })
    );
  });

  it("updates EmailLog to failed and re-throws on error", async () => {
    vi.mocked(prisma.emailLog.create as any).mockResolvedValue({
      id: 9,
      details: { provider: "resend" },
    });
    vi.mocked(resendSendMock).mockRejectedValue(new Error("Resend API failure"));

    await expect(
      emailService.sendEmail({ to: "a@b.com", subject: "Hi", text: "Body" })
    ).rejects.toThrow("Resend API failure");

    expect(prisma.emailLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 9 },
        data: expect.objectContaining({
          status: "failed",
          attemptCount: 1,
          details: expect.objectContaining({ error: "Resend API failure" }),
        }),
      })
    );
  });

  it("does not create an EmailLog for testConnection", async () => {
    await emailService.testConnection();

    expect(prisma.emailLog.create).not.toHaveBeenCalled();
    expect(prisma.emailLog.update).not.toHaveBeenCalled();
  });
});
