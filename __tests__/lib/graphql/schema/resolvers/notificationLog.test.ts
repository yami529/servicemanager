// @vitest-environment node

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    pushNotification: { count: vi.fn(), findMany: vi.fn() },
    sMSNotification: { count: vi.fn(), findMany: vi.fn() },
    emailLog: { count: vi.fn(), findMany: vi.fn() },
  },
}));

import { prisma } from "@/lib/db/prisma";
import { notificationLogResolvers } from "@/lib/graphql/schema/resolvers/notificationLog";

beforeEach(() => vi.clearAllMocks());

describe("notificationLogSummary", () => {
  it("returns calendar-month totals per channel", async () => {
    vi.mocked(prisma.pushNotification.count as any)
      .mockResolvedValueOnce(10)
      .mockResolvedValueOnce(8)
      .mockResolvedValueOnce(2);
    vi.mocked(prisma.sMSNotification.count as any)
      .mockResolvedValueOnce(20)
      .mockResolvedValueOnce(18)
      .mockResolvedValueOnce(2);
    vi.mocked(prisma.emailLog.count as any)
      .mockResolvedValueOnce(5)
      .mockResolvedValueOnce(4)
      .mockResolvedValueOnce(1);

    const result = await notificationLogResolvers.Query.notificationLogSummary();

    expect(result.push).toEqual({ total: 10, sent: 8, failed: 2 });
    expect(result.sms).toEqual({ total: 20, sent: 18, failed: 2 });
    expect(result.email).toEqual({ total: 5, sent: 4, failed: 1 });
  });
});

describe("pushNotificationLogs", () => {
  it("returns data + pagination", async () => {
    vi.mocked(prisma.pushNotification.findMany as any).mockResolvedValue([]);
    vi.mocked(prisma.pushNotification.count as any).mockResolvedValue(0);

    const result = await notificationLogResolvers.Query.pushNotificationLogs(undefined, {
      page: 1,
      pageSize: 20,
    });

    expect(result.data).toEqual([]);
    expect(result.pagination).toMatchObject({ page: 1, pageSize: 20, total: 0, totalPages: 0 });
  });

  it("applies status, search and date filters", async () => {
    vi.mocked(prisma.pushNotification.findMany as any).mockResolvedValue([]);
    vi.mocked(prisma.pushNotification.count as any).mockResolvedValue(0);

    await notificationLogResolvers.Query.pushNotificationLogs(undefined, {
      page: 1,
      pageSize: 20,
      status: "SENT",
      search: "hello",
      startDate: "2026-08-01",
      endDate: "2026-08-31",
    });

    const findManyCall = vi.mocked(prisma.pushNotification.findMany as any).mock.calls[0][0];
    expect(findManyCall.where.status).toBe("SENT");
    expect(findManyCall.where.OR).toEqual([
      { title: { contains: "hello", mode: "insensitive" } },
      { body: { contains: "hello", mode: "insensitive" } },
    ]);
    expect(findManyCall.where.createdAt.gte).toEqual(new Date("2026-08-01"));
    expect(findManyCall.where.createdAt.lte).toBeInstanceOf(Date);
  });
});

describe("smsNotificationLogs", () => {
  it("returns data + pagination", async () => {
    vi.mocked(prisma.sMSNotification.findMany as any).mockResolvedValue([]);
    vi.mocked(prisma.sMSNotification.count as any).mockResolvedValue(0);

    const result = await notificationLogResolvers.Query.smsNotificationLogs(undefined, {
      page: 1,
      pageSize: 20,
    });

    expect(result.data).toEqual([]);
    expect(result.pagination).toMatchObject({ page: 1, pageSize: 20, total: 0, totalPages: 0 });
  });

  it("applies status, search and date filters", async () => {
    vi.mocked(prisma.sMSNotification.findMany as any).mockResolvedValue([]);
    vi.mocked(prisma.sMSNotification.count as any).mockResolvedValue(0);

    await notificationLogResolvers.Query.smsNotificationLogs(undefined, {
      page: 1,
      pageSize: 20,
      status: "sent",
      search: "26599",
      startDate: "2026-08-01",
      endDate: "2026-08-31",
    });

    const findManyCall = vi.mocked(prisma.sMSNotification.findMany as any).mock.calls[0][0];
    expect(findManyCall.where.status).toBe("sent");
    expect(findManyCall.where.OR).toEqual([
      { msisdn: { contains: "26599", mode: "insensitive" } },
      { message: { contains: "26599", mode: "insensitive" } },
    ]);
    expect(findManyCall.where.createdAt.gte).toEqual(new Date("2026-08-01"));
    expect(findManyCall.where.createdAt.lte).toBeInstanceOf(Date);
  });
});

describe("emailNotificationLogs", () => {
  it("returns data + pagination", async () => {
    vi.mocked(prisma.emailLog.findMany as any).mockResolvedValue([]);
    vi.mocked(prisma.emailLog.count as any).mockResolvedValue(0);

    const result = await notificationLogResolvers.Query.emailNotificationLogs(undefined, {
      page: 1,
      pageSize: 20,
    });

    expect(result.data).toEqual([]);
    expect(result.pagination).toMatchObject({ page: 1, pageSize: 20, total: 0, totalPages: 0 });
  });

  it("applies status, search and date filters", async () => {
    vi.mocked(prisma.emailLog.findMany as any).mockResolvedValue([]);
    vi.mocked(prisma.emailLog.count as any).mockResolvedValue(0);

    await notificationLogResolvers.Query.emailNotificationLogs(undefined, {
      page: 1,
      pageSize: 20,
      status: "failed",
      search: "statement",
      startDate: "2026-08-01",
      endDate: "2026-08-31",
    });

    const findManyCall = vi.mocked(prisma.emailLog.findMany as any).mock.calls[0][0];
    expect(findManyCall.where.status).toBe("failed");
    expect(findManyCall.where.OR).toEqual([
      { to: { contains: "statement", mode: "insensitive" } },
      { subject: { contains: "statement", mode: "insensitive" } },
    ]);
    expect(findManyCall.where.createdAt.gte).toEqual(new Date("2026-08-01"));
    expect(findManyCall.where.createdAt.lte).toBeInstanceOf(Date);
  });
});
