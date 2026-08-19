import { prisma } from '@/lib/db/prisma'
import { Prisma } from '@prisma/client'

export async function queryFtReport(params: { dateFrom: Date; dateTo: Date; transactionType: string; page: number; pageSize: number }) {
  const skip = (params.page - 1) * params.pageSize
  const where: any = {
    source: 'MOBILE_BANKING',
    createdAt: { gte: params.dateFrom, lte: params.dateTo },
  }
  if (params.transactionType !== 'ALL') {
    where.type = params.transactionType
  }
  const [rows, total] = await prisma.$transaction([
    prisma.fdhTransaction.findMany({
      where,
      select: {
        createdAt: true,
        t24Reference: true,
        reference: true,
        fromAccountNumber: true,
        amount: true,
        type: true,
        toAccountNumber: true,
        toBankName: true,
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: params.pageSize,
    }),
    prisma.fdhTransaction.count({ where }),
  ])
  return {
    rows: rows.map((row: any) => ({
      transactionDate: row.createdAt,
      ftReference: row.t24Reference ?? row.reference ?? '—',
      account: row.fromAccountNumber ?? '—',
      amount: row.amount?.toNumber() ?? 0,
      transactionType: row.type,
      destinationAccount: row.toAccountNumber ?? '—',
      destinationBank: row.toBankName ?? '—',
    })),
    total,
  }
}

export async function queryTransactionalSummary(params: { dateFrom?: Date; dateTo?: Date }) {
  const where: any = { source: 'MOBILE_BANKING' }
  if (params.dateFrom || params.dateTo) {
    where.createdAt = {}
    if (params.dateFrom) where.createdAt.gte = params.dateFrom
    if (params.dateTo) where.createdAt.lte = params.dateTo
  }
  const groups = await prisma.fdhTransaction.groupBy({
    by: ['type'],
    where,
    _count: { id: true },
    _sum: { amount: true },
  })
  return {
    rows: groups.map((g: any) => ({
      transactionType: g.type,
      volume: g._count.id,
      totalValue: g._sum.amount?.toNumber() ?? 0,
    })),
    total: groups.length,
  }
}

export async function queryTransactionsByDate(params: { dateFrom: Date; dateTo: Date; page: number; pageSize: number }) {
  const skip = (params.page - 1) * params.pageSize

  const rows = await prisma.$queryRaw<
    { type: string; txn_date: Date; volume: number; total_value: number }[]
  >(
    Prisma.sql`
      SELECT
        type,
        DATE(created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Africa/Blantyre') AS txn_date,
        COUNT(*)::int AS volume,
        SUM(amount)::float AS total_value
      FROM fdh_transactions
      WHERE created_at BETWEEN ${params.dateFrom} AND ${params.dateTo}
        AND source = 'MOBILE_BANKING'
      GROUP BY type, txn_date
      ORDER BY txn_date DESC, type
      LIMIT ${params.pageSize} OFFSET ${skip}
    `
  )

  const [{ total }] = await prisma.$queryRaw<[{ total: bigint }]>(
    Prisma.sql`
      SELECT COUNT(*) AS total FROM (
        SELECT
          type,
          DATE(created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Africa/Blantyre') AS txn_date
        FROM fdh_transactions
        WHERE created_at BETWEEN ${params.dateFrom} AND ${params.dateTo}
          AND source = 'MOBILE_BANKING'
        GROUP BY type, txn_date
      ) grouped
    `
  )

  return {
    rows: rows.map((r) => ({
      transactionType: r.type,
      volume: r.volume,
      totalValue: r.total_value,
      transactionDate: r.txn_date,
    })),
    total: Number(total),
  }
}

export async function queryTransactionsByCategory(params: { dateFrom: Date; dateTo: Date }) {
  const where: any = { source: 'MOBILE_BANKING', createdAt: { gte: params.dateFrom, lte: params.dateTo } }
  const groups = await prisma.fdhTransaction.groupBy({
    by: ['type'],
    where,
    _count: { id: true },
    _sum: { amount: true },
  })
  return {
    rows: groups.map((g: any) => ({
      transactionType: g.type,
      volume: g._count.id,
      totalValue: g._sum.amount?.toNumber() ?? 0,
    })),
    total: groups.length,
  }
}

export async function queryTransactionsByCategoryDate(params: { dateFrom: Date; dateTo: Date }) {
  const rows = await prisma.$queryRaw<
    { type: string; txn_date: Date; volume: number; total_value: number }[]
  >(
    Prisma.sql`
      SELECT
        type,
        DATE(created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Africa/Blantyre') AS txn_date,
        COUNT(*)::int AS volume,
        SUM(amount)::float AS total_value
      FROM fdh_transactions
      WHERE created_at BETWEEN ${params.dateFrom} AND ${params.dateTo}
        AND source = 'MOBILE_BANKING'
      GROUP BY type, txn_date
      ORDER BY txn_date DESC, type
      LIMIT 500
    `
  )
  return {
    rows: rows.map((r: any) => ({
      transactionType: r.type,
      transactionDate: r.txn_date,
      volume: r.volume,
      totalValue: r.total_value,
    })),
    total: rows.length,
  }
}

export async function queryTransactionsByDescriptionDate(params: { dateFrom: Date; dateTo: Date }) {
  const rows = await prisma.$queryRaw<
    { description: string; txn_date: Date; volume: number; total_value: number }[]
  >(
    Prisma.sql`
      SELECT
        description,
        DATE(created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Africa/Blantyre') AS txn_date,
        COUNT(*)::int AS volume,
        SUM(amount)::float AS total_value
      FROM fdh_transactions
      WHERE created_at BETWEEN ${params.dateFrom} AND ${params.dateTo}
        AND source = 'MOBILE_BANKING'
      GROUP BY description, txn_date
      ORDER BY txn_date DESC, description
      LIMIT 500
    `
  )
  return {
    rows: rows.map((r: any) => ({
      description: r.description,
      transactionDate: r.txn_date,
      volume: r.volume,
      totalValue: r.total_value,
    })),
    total: rows.length,
  }
}

export async function queryTransactionTrends(params: { dateFrom: Date; dateTo: Date; page: number; pageSize: number }) {
  const skip = (params.page - 1) * params.pageSize
  const rows = await prisma.fdhTransaction.findMany({
    where: { createdAt: { gte: params.dateFrom, lte: params.dateTo } },
    select: {
      type: true,
      amount: true,
      createdAt: true,
      initiatedBy: {
        select: {
          registeredAtBranch: { select: { name: true } },
          createdAt: true,
        },
      },
    },
    skip,
    take: params.pageSize,
    orderBy: { createdAt: 'desc' },
  })

  // Group in-memory by type + branch
  const groups = new Map<string, { volume: number; totalValue: number }>()
  for (const row of rows) {
    const branch = row.initiatedBy?.registeredAtBranch?.name ?? '(no branch)'
    const key = `${row.type}::${branch}`
    const existing = groups.get(key) ?? { volume: 0, totalValue: 0 }
    existing.volume += 1
    existing.totalValue += row.amount?.toNumber() ?? 0
    groups.set(key, existing)
  }

  const mapped = Array.from(groups.entries()).map(([key, agg]) => {
    const [type, branch] = key.split('::')
    return {
      transactionType: type,
      branchOfRegistration: branch,
      dateOfRegistration: rows[0]?.initiatedBy?.createdAt ?? null,
      volume: agg.volume,
      totalValue: agg.totalValue,
    }
  })

  return { rows: mapped, total: mapped.length }
}
