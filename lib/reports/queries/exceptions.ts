import { prisma } from '@/lib/db/prisma'
import { Prisma } from '@prisma/client'

export async function queryExceptionsLog(params: {
  dateFrom: Date
  dateTo: Date
  activityType: string
  page: number
  pageSize: number
}) {
  const skip = (params.page - 1) * params.pageSize

  // When activityType is not ALL, only query the relevant table(s)
  if (params.activityType === 'LOGIN_ATTEMPT') {
    const [rows, total] = await prisma.$transaction([
      prisma.deviceLoginAttempt.findMany({
        where: {
          status: { in: ['FAILED_CREDENTIALS', 'FAILED_OTP', 'FAILED_DEVICE_BLOCKED', 'EXPIRED'] },
          attemptedAt: { gte: params.dateFrom, lte: params.dateTo },
        },
        select: {
          attemptedAt: true,
          mobileUserId: true,
          failureReason: true,
          ipAddress: true,
        },
        orderBy: { attemptedAt: 'desc' },
        skip,
        take: params.pageSize,
      }),
      prisma.deviceLoginAttempt.count({
        where: {
          status: { in: ['FAILED_CREDENTIALS', 'FAILED_OTP', 'FAILED_DEVICE_BLOCKED', 'EXPIRED'] },
          attemptedAt: { gte: params.dateFrom, lte: params.dateTo },
        },
      }),
    ])
    return {
      rows: rows.map((r: any) => ({
        activityType: 'LOGIN_ATTEMPT',
        occurredAt: r.attemptedAt,
        userId: r.mobileUserId ? String(r.mobileUserId) : '—',
        description: r.failureReason ?? '—',
        ipAddress: r.ipAddress ?? '—',
      })),
      total,
    }
  }

  if (params.activityType === 'FAILED_TRANSACTION') {
    const [rows, total] = await prisma.$transaction([
      prisma.fdhTransaction.findMany({
        where: {
          status: { in: ['FAILED', 'FAILED_PERMANENT'] },
          createdAt: { gte: params.dateFrom, lte: params.dateTo },
        },
        select: {
          createdAt: true,
          initiatedByUserId: true,
          errorMessage: true,
          type: true,
          t24Reference: true,
          reference: true,
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: params.pageSize,
      }),
      prisma.fdhTransaction.count({
        where: {
          status: { in: ['FAILED', 'FAILED_PERMANENT'] },
          createdAt: { gte: params.dateFrom, lte: params.dateTo },
        },
      }),
    ])
    return {
      rows: rows.map((r: any) => ({
        activityType: 'FAILED_TRANSACTION',
        occurredAt: r.createdAt,
        userId: r.initiatedByUserId ? String(r.initiatedByUserId) : '—',
        description: r.errorMessage ?? '—',
        ipAddress: '—',
        transactionType: r.type,
        ftReference: r.t24Reference ?? r.reference ?? '—',
      })),
      total,
    }
  }

  if (params.activityType === 'SUSPICIOUS_ACTIVITY') {
    const [rows, total] = await prisma.$transaction([
      prisma.suspiciousActivityLog.findMany({
        where: {
          detectedAt: { gte: params.dateFrom, lte: params.dateTo },
        },
        select: {
          detectedAt: true,
          mobileUserId: true,
          suspicionReason: true,
          ipAddress: true,
        },
        orderBy: { detectedAt: 'desc' },
        skip,
        take: params.pageSize,
      }),
      prisma.suspiciousActivityLog.count({
        where: {
          detectedAt: { gte: params.dateFrom, lte: params.dateTo },
        },
      }),
    ])
    return {
      rows: rows.map((r: any) => ({
        activityType: 'SUSPICIOUS_ACTIVITY',
        occurredAt: r.detectedAt,
        userId: r.mobileUserId ? String(r.mobileUserId) : '—',
        description: r.suspicionReason ?? '—',
        ipAddress: r.ipAddress ?? '—',
      })),
      total,
    }
  }

  // ALL — use UNION ALL for correct pagination
  const rows = await prisma.$queryRaw<
    {
      activity_type: string
      occurred_at: Date
      user_id: string
      description: string
      ip_address: string | null
    }[]
  >(
    Prisma.sql`
      SELECT activity_type, occurred_at, user_id, description, ip_address FROM (
        SELECT
          'LOGIN_ATTEMPT' AS activity_type,
          attempted_at AS occurred_at,
          mobile_user_id::text AS user_id,
          failure_reason AS description,
          ip_address
        FROM fdh_device_login_attempts
        WHERE status IN ('FAILED_CREDENTIALS','FAILED_OTP','FAILED_DEVICE_BLOCKED','EXPIRED')
          AND attempted_at BETWEEN ${params.dateFrom} AND ${params.dateTo}

        UNION ALL

        SELECT
          'FAILED_TRANSACTION' AS activity_type,
          created_at AS occurred_at,
          initiated_by_user_id::text AS user_id,
          error_message AS description,
          NULL AS ip_address
        FROM fdh_transactions
        WHERE status IN ('FAILED','FAILED_PERMANENT')
          AND created_at BETWEEN ${params.dateFrom} AND ${params.dateTo}

        UNION ALL

        SELECT
          'SUSPICIOUS_ACTIVITY' AS activity_type,
          detected_at AS occurred_at,
          mobile_user_id::text AS user_id,
          suspicion_reason::text AS description,
          ip_address
        FROM suspicious_activity_log
        WHERE detected_at BETWEEN ${params.dateFrom} AND ${params.dateTo}
      ) combined
      ORDER BY occurred_at DESC
      LIMIT ${params.pageSize} OFFSET ${skip}
    `
  )

  const [{ total }] = await prisma.$queryRaw<[{ total: bigint }]>(
    Prisma.sql`
      SELECT COUNT(*) AS total FROM (
        SELECT 1 FROM fdh_device_login_attempts
        WHERE status IN ('FAILED_CREDENTIALS','FAILED_OTP','FAILED_DEVICE_BLOCKED','EXPIRED')
          AND attempted_at BETWEEN ${params.dateFrom} AND ${params.dateTo}
        UNION ALL
        SELECT 1 FROM fdh_transactions
        WHERE status IN ('FAILED','FAILED_PERMANENT')
          AND created_at BETWEEN ${params.dateFrom} AND ${params.dateTo}
        UNION ALL
        SELECT 1 FROM suspicious_activity_log
        WHERE detected_at BETWEEN ${params.dateFrom} AND ${params.dateTo}
      ) combined
    `
  )

  return {
    rows: rows.map((r: any) => ({
      activityType: r.activity_type,
      occurredAt: r.occurred_at,
      userId: r.user_id ?? '—',
      description: r.description ?? '—',
      ipAddress: r.ip_address ?? '—',
    })),
    total: Number(total),
  }
}

export async function queryFailedTransactions(params: {
  dateFrom: Date
  dateTo: Date
  page: number
  pageSize: number
}) {
  const skip = (params.page - 1) * params.pageSize
  const where: any = {
    status: { in: ['FAILED', 'FAILED_PERMANENT'] },
    createdAt: { gte: params.dateFrom, lte: params.dateTo },
  }
  const [rows, total] = await prisma.$transaction([
    prisma.fdhTransaction.findMany({
      where,
      select: {
        createdAt: true,
        type: true,
        t24Reference: true,
        errorMessage: true,
        reference: true,
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: params.pageSize,
    }),
    prisma.fdhTransaction.count({ where }),
  ])
  return {
    rows: rows.map((r: any) => ({
      transactionDate: r.createdAt,
      transactionType: r.type,
      ftReference: r.t24Reference ?? r.reference ?? '—',
      reasonForFailure: r.errorMessage ?? '—',
    })),
    total,
  }
}
