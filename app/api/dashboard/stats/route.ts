import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import {
  RegistrationStatus,
  CheckbookRequestStatus,
  BillerTransactionStatus,
} from "@prisma/client";

function getLast30Days(): string[] {
  const dates: string[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    d.setHours(0, 0, 0, 0);
    dates.push(d.toISOString().split("T")[0]);
  }
  return dates;
}

function fillDateSeries(
  raw: { date: string; count: number | bigint }[],
  defaultValue: number = 0
): { date: string; count: number }[] {
  const dates = getLast30Days();
  const map = new Map<string, number>();
  for (const row of raw) {
    map.set(row.date, Number(row.count));
  }
  return dates.map((date) => ({ date, count: map.get(date) ?? defaultValue }));
}

export async function GET() {
  try {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    thirtyDaysAgo.setHours(0, 0, 0, 0);

    const [
      totalMobileUsers,
      totalAccounts,
      totalDevices,
      totalSessions,
      activeSessions,
      totalLoginAttempts,
      successfulLogins,
      failedLogins,
      totalBeneficiaries,
      totalRegistrationRequests,
      pendingRegistrations,
      totalCheckbookRequests,
      pendingCheckbooks,
      totalBillerTransactions,
      completedBillerTransactions,
      failedBillerTransactions,
      // Chart data
      transactionsByDateRaw,
      transactionsByStatus,
      transactionsByType,
      registrationsByDateRaw,
      billerTransactionsByStatus,
    ] = await Promise.all([
      // Only count MOBILE_BANKING users (exclude WALLET, AGENT, MERCHANT)
      prisma.mobileUser.count({
        where: { isActive: true, context: "MOBILE_BANKING" as any },
      }),
      // Only MOBILE_BANKING accounts that are not hidden
      prisma.mobileUserAccount.count({
        where: { isActive: true, context: "MOBILE_BANKING" as any, isHidden: false },
      }),
      prisma.mobileDevice.count({ where: { isActive: true } }),
      prisma.deviceSession.count(),
      prisma.deviceSession.count({
        where: {
          isActive: true,
          expiresAt: { gt: new Date() },
        },
      }),
      // Login attempts in last 30 days only
      prisma.deviceLoginAttempt.count({
        where: { attemptedAt: { gte: thirtyDaysAgo } },
      }),
      // Successful logins in last 30 days
      prisma.deviceLoginAttempt.count({
        where: {
          attemptedAt: { gte: thirtyDaysAgo },
          status: { in: ["SUCCESS", "VERIFIED"] as any },
        },
      }),
      // Failed logins in last 30 days
      prisma.deviceLoginAttempt.count({
        where: {
          attemptedAt: { gte: thirtyDaysAgo },
          status: { in: ["FAILED_CREDENTIALS", "FAILED_OTP", "FAILED_DEVICE_BLOCKED"] as any },
        },
      }),
      prisma.beneficiary.count({ where: { isActive: true } }),
      prisma.requestedRegistration.count(),
      prisma.requestedRegistration.count({
        where: { status: RegistrationStatus.PENDING },
      }),
      prisma.checkbookRequest.count(),
      prisma.checkbookRequest.count({
        where: { status: CheckbookRequestStatus.PENDING },
      }),
      prisma.billerTransaction.count(),
      prisma.billerTransaction.count({
        where: { status: BillerTransactionStatus.COMPLETED },
      }),
      prisma.billerTransaction.count({
        where: { status: BillerTransactionStatus.FAILED },
      }),
      // Chart: transactions by date (last 30 days)
      prisma.$queryRaw<
        { date: string; count: number | bigint }[]
      >`
        SELECT DATE(created_at) as date, COUNT(*) as count
        FROM fdh_transactions
        WHERE created_at >= ${thirtyDaysAgo}
        GROUP BY DATE(created_at)
        ORDER BY date ASC
      `,
      // Chart: transactions by status
      prisma.fdhTransaction.groupBy({
        by: ["status"],
        _count: { status: true },
      }),
      // Chart: transactions by type
      prisma.fdhTransaction.groupBy({
        by: ["type"],
        _count: { type: true },
      }),
      // Chart: registrations by date (last 30 days)
      prisma.$queryRaw<
        { date: string; count: number | bigint }[]
      >`
        SELECT DATE(created_at) as date, COUNT(*) as count
        FROM requested_registrations
        WHERE created_at >= ${thirtyDaysAgo}
        GROUP BY DATE(created_at)
        ORDER BY date ASC
      `,
      // Chart: biller transactions by status
      prisma.billerTransaction.groupBy({
        by: ["status"],
        _count: { status: true },
      }),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        totalMobileUsers,
        totalAccounts,
        totalDevices,
        totalSessions,
        activeSessions,
        totalLoginAttempts,
        successfulLogins,
        failedLogins,
        totalBeneficiaries,
        totalRegistrationRequests,
        pendingRegistrations,
        totalCheckbookRequests,
        pendingCheckbooks,
        totalBillerTransactions,
        completedBillerTransactions,
        failedBillerTransactions,
        updatedAt: new Date().toISOString(),
        // Chart data
        transactionsByDate: fillDateSeries(transactionsByDateRaw),
        transactionsByStatus: transactionsByStatus.map((s) => ({
          status: s.status,
          count: s._count.status,
        })),
        transactionsByType: transactionsByType.map((t) => ({
          type: t.type,
          count: t._count.type,
        })),
        registrationsByDate: fillDateSeries(registrationsByDateRaw),
        billerTransactionsByStatus: billerTransactionsByStatus.map((s) => ({
          status: s.status,
          count: s._count.status,
        })),
      },
    });
  } catch (error) {
    console.error("Dashboard stats error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to fetch dashboard statistics",
      },
      { status: 500 }
    );
  }
}
