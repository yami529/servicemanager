import { describe, it, expect, vi, beforeEach } from "vitest";
import { POST } from "@/app/api/communications/bulk/route";
import { NextRequest } from "next/server";

const mockFindMany = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db/prisma", () => ({
  prisma: { mobileUser: { findMany: mockFindMany } },
}));

vi.mock("@/lib/services/sms/sms-service", () => ({
  ESBSMSService: { sendSMS: vi.fn().mockResolvedValue({ success: true }) },
}));

vi.mock("@/lib/services/email", () => ({
  emailService: { sendEmail: vi.fn().mockResolvedValue(true) },
}));

function makeRequest(body: any) {
  return new NextRequest("http://localhost/api/communications/bulk", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/communications/bulk", () => {
  it("returns 400 when channel is missing", async () => {
    const res = await POST(makeRequest({ body: "hello" }));
    expect(res.status).toBe(400);
  });

  it("returns 400 when body is missing", async () => {
    const res = await POST(makeRequest({ channel: "SMS" }));
    expect(res.status).toBe(400);
  });

  it("returns 400 when subject is missing for email", async () => {
    const res = await POST(makeRequest({ channel: "EMAIL", body: "hello" }));
    expect(res.status).toBe(400);
  });

  it("returns 400 when neither filter nor userIds provided", async () => {
    const res = await POST(
      makeRequest({ channel: "SMS", body: "hello", filter: {} })
    );
    expect(res.status).toBe(400);
  });

  it("sends SMS to users matching a status filter", async () => {
    mockFindMany.mockResolvedValue([
      { id: 1, phoneNumber: "+265111111111", email: null },
      { id: 2, phoneNumber: "+265222222222", email: null },
    ]);

    const { ESBSMSService } = await import("@/lib/services/sms/sms-service");

    const res = await POST(
      makeRequest({
        channel: "SMS",
        body: "Test message",
        filter: { status: "DEREGISTERED" },
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.smsSent).toBe(2);
    expect(json.data.totalUsers).toBe(2);
    expect(ESBSMSService.sendSMS).toHaveBeenCalledTimes(2);
  });

  it("sends email to users with email addresses", async () => {
    mockFindMany.mockResolvedValue([
      { id: 1, phoneNumber: null, email: "user1@test.com" },
      { id: 2, phoneNumber: null, email: "user2@test.com" },
    ]);

    const { emailService } = await import("@/lib/services/email");

    const res = await POST(
      makeRequest({
        channel: "EMAIL",
        subject: "Test",
        body: "Test body",
        filter: { status: "ACTIVE" },
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.emailSent).toBe(2);
    expect(emailService.sendEmail).toHaveBeenCalledTimes(2);
  });

  it("sends to specific userIds when provided", async () => {
    mockFindMany.mockResolvedValue([
      { id: 5, phoneNumber: "+265555555555", email: null },
    ]);

    const res = await POST(
      makeRequest({
        channel: "SMS",
        body: "Test",
        userIds: [5],
      })
    );

    expect(res.status).toBe(200);
    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: [5] } },
      })
    );
  });

  it("handles errors gracefully", async () => {
    mockFindMany.mockResolvedValue([
      { id: 1, phoneNumber: "+265111111111", email: null },
    ]);

    const { ESBSMSService } = await import("@/lib/services/sms/sms-service");
    vi.mocked(ESBSMSService.sendSMS).mockRejectedValueOnce(
      new Error("Provider error")
    );

    const res = await POST(
      makeRequest({
        channel: "SMS",
        body: "Test",
        filter: { status: "BLOCKED" },
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.smsSent).toBe(0);
    expect(json.data.errors).toHaveLength(1);
    expect(json.data.errors[0].error).toContain("Provider error");
  });
});
