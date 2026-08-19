import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "@/app/api/dashboard/stats/route";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    mobileUser: { count: vi.fn() },
    mobileUserAccount: { count: vi.fn() },
    mobileDevice: { count: vi.fn() },
    deviceSession: { count: vi.fn() },
    deviceLoginAttempt: { count: vi.fn() },
    beneficiary: { count: vi.fn() },
    requestedRegistration: { count: vi.fn() },
    checkbookRequest: { count: vi.fn() },
    billerTransaction: { count: vi.fn(), groupBy: vi.fn() },
    fdhTransaction: { groupBy: vi.fn() },
    $queryRaw: vi.fn(),
  },
}));

import { prisma } from "@/lib/db/prisma";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.mobileUser.count).mockResolvedValue(42);
  vi.mocked(prisma.mobileUserAccount.count).mockResolvedValue(100);
  vi.mocked(prisma.mobileDevice.count).mockResolvedValue(80);
  vi.mocked(prisma.deviceSession.count).mockResolvedValue(200);
  vi.mocked(prisma.deviceLoginAttempt.count).mockResolvedValue(50);
  vi.mocked(prisma.beneficiary.count).mockResolvedValue(30);
  vi.mocked(prisma.requestedRegistration.count).mockResolvedValue(10);
  vi.mocked(prisma.checkbookRequest.count).mockResolvedValue(5);
  vi.mocked(prisma.billerTransaction.count).mockResolvedValue(500);
  vi.mocked(prisma.billerTransaction.groupBy).mockResolvedValue([
    { status: "COMPLETED", _count: { status: 400 } },
    { status: "FAILED", _count: { status: 50 } },
  ]);
  vi.mocked(prisma.fdhTransaction.groupBy).mockResolvedValue([]);
  vi.mocked(prisma.$queryRaw).mockResolvedValue([]);
});

describe("GET /api/dashboard/stats", () => {
  it("returns 200 with all stat fields", async () => {
    const res = await GET();
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data).toBeDefined();
    expect(body.data.totalMobileUsers).toBe(42);
    expect(body.data.totalAccounts).toBe(100);
    expect(body.data.totalDevices).toBe(80);
    expect(body.data.totalSessions).toBe(200);
    expect(body.data.totalLoginAttempts).toBe(50);
    expect(body.data.successfulLogins).toBe(50);
    expect(body.data.failedLogins).toBe(50);
    expect(body.data.updatedAt).toBeDefined();
  });

  it("scopes totalMobileUsers to MOBILE_BANKING context", async () => {
    await GET();
    expect(prisma.mobileUser.count).toHaveBeenCalledWith({
      where: { isActive: true, context: "MOBILE_BANKING" },
    });
  });

  it("scopes totalAccounts to MOBILE_BANKING and excludes hidden", async () => {
    await GET();
    expect(prisma.mobileUserAccount.count).toHaveBeenCalledWith({
      where: { isActive: true, context: "MOBILE_BANKING", isHidden: false },
    });
  });

  it("scopes login attempts to last 30 days", async () => {
    await GET();
    const callArg = vi.mocked(prisma.deviceLoginAttempt.count).mock.calls[0][0];
    expect(callArg?.where?.attemptedAt).toBeDefined();
    expect(callArg?.where?.attemptedAt).toHaveProperty("gte");
  });

  it("filters successfulLogins by SUCCESS and VERIFIED statuses", async () => {
    await GET();
    const callArg = vi.mocked(prisma.deviceLoginAttempt.count).mock.calls[1][0];
    expect(callArg?.where?.status?.in).toContain("SUCCESS");
    expect(callArg?.where?.status?.in).toContain("VERIFIED");
  });

  it("filters failedLogins by FAILED statuses", async () => {
    await GET();
    const callArg = vi.mocked(prisma.deviceLoginAttempt.count).mock.calls[2][0];
    expect(callArg?.where?.status?.in).toContain("FAILED_CREDENTIALS");
    expect(callArg?.where?.status?.in).toContain("FAILED_OTP");
    expect(callArg?.where?.status?.in).toContain("FAILED_DEVICE_BLOCKED");
  });

  it("includes chart data with 30-day series", async () => {
    const res = await GET();
    const body = await res.json();
    expect(body.data.transactionsByDate).toHaveLength(30);
    expect(body.data.registrationsByDate).toHaveLength(30);
    expect(body.data.transactionsByStatus).toEqual([]);
    expect(body.data.transactionsByType).toEqual([]);
    expect(body.data.billerTransactionsByStatus).toEqual([
      { status: "COMPLETED", count: 400 },
      { status: "FAILED", count: 50 },
    ]);
  });

  it("returns 500 on error", async () => {
    vi.mocked(prisma.mobileUser.count).mockRejectedValue(new Error("DB down"));
    const res = await GET();
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBe("Failed to fetch dashboard statistics");
  });
});
