import { prisma } from '@/lib/db/prisma'

function buildStatusWhere(status: string) {
  if (status === 'ACTIVE') return { isActive: true, isBlocked: false }
  if (status === 'DEACTIVATED') return { OR: [{ isActive: false }, { isBlocked: true }] }
  return {}
}

const REGISTERED_CUSTOMER_INCLUDE = {
  profile: { select: { firstName: true, lastName: true } },
  kyc: { select: { kycComplete: true, kycVerifiedAt: true } },
  registeredAtBranch: { select: { name: true } },
  accounts: { where: { isPrimary: true }, select: { accountNumber: true }, take: 1 },
} as const

function mapRegisteredCustomerRows(rows: any[]) {
  return rows.map((row: any) => ({
    profileId: String(row.id),
    profileName: `${row.profile?.firstName ?? ''} ${row.profile?.lastName ?? ''}`.trim() || '—',
    customerId: row.customerNumber ?? '—',
    status: row.isActive && !row.isBlocked ? 'ACTIVE' : 'DEACTIVATED',
    mobileNumber: row.phoneNumber ?? '—',
    kycUpdated: row.kyc?.kycComplete ?? false,
    dateOpened: row.createdAt,
    createdBy: row.createdBy ?? '—',
    authorisedBy: row.authorisedBy ?? '—',
    registeredAt: row.registeredAtBranch?.name ?? '—',
    accountNumber: row.accounts?.[0]?.accountNumber ?? '—',
  }))
}

export async function queryRegisteredCustomers(params: { status: string; page: number; pageSize: number }) {
  const skip = (params.page - 1) * params.pageSize
  const where = { context: 'MOBILE_BANKING' as const, ...buildStatusWhere(params.status) }
  const [rows, total] = await prisma.$transaction([
    prisma.mobileUser.findMany({ where, include: REGISTERED_CUSTOMER_INCLUDE, orderBy: { createdAt: 'desc' }, skip, take: params.pageSize }),
    prisma.mobileUser.count({ where }),
  ])
  return { rows: mapRegisteredCustomerRows(rows), total }
}

export async function queryRegisteredCustomersByDate(params: { status: string; dateFrom: Date; dateTo: Date; page: number; pageSize: number }) {
  const skip = (params.page - 1) * params.pageSize
  const where = { context: 'MOBILE_BANKING' as const, createdAt: { gte: params.dateFrom, lte: params.dateTo }, ...buildStatusWhere(params.status) }
  const [rows, total] = await prisma.$transaction([
    prisma.mobileUser.findMany({ where, include: REGISTERED_CUSTOMER_INCLUDE, orderBy: { createdAt: 'desc' }, skip, take: params.pageSize }),
    prisma.mobileUser.count({ where }),
  ])
  return { rows: mapRegisteredCustomerRows(rows), total }
}

export async function queryRegisteredCustomersGroupedByBranch(params: { status: string; page: number; pageSize: number }) {
  const skip = (params.page - 1) * params.pageSize
  const where = { context: 'MOBILE_BANKING' as const, ...buildStatusWhere(params.status) }
  const [rows, total] = await prisma.$transaction([
    prisma.mobileUser.findMany({ where, include: REGISTERED_CUSTOMER_INCLUDE, orderBy: { registeredAtBranch: { name: 'asc' } }, skip, take: params.pageSize }),
    prisma.mobileUser.count({ where }),
  ])
  return { rows: mapRegisteredCustomerRows(rows), total }
}

export async function queryRegisteredCustomersByBranch(params: { status: string; branchId: string; page: number; pageSize: number }) {
  const skip = (params.page - 1) * params.pageSize
  const where = { context: 'MOBILE_BANKING' as const, registeredAtBranchId: params.branchId, ...buildStatusWhere(params.status) }
  const [rows, total] = await prisma.$transaction([
    prisma.mobileUser.findMany({ where, include: REGISTERED_CUSTOMER_INCLUDE, orderBy: { createdAt: 'desc' }, skip, take: params.pageSize }),
    prisma.mobileUser.count({ where }),
  ])
  return { rows: mapRegisteredCustomerRows(rows), total }
}

export async function queryRegisteredCustomersByOpeningDate(params: { status: string; dateFrom: Date; dateTo: Date; page: number; pageSize: number }) {
  const skip = (params.page - 1) * params.pageSize
  const where = { context: 'MOBILE_BANKING' as const, createdAt: { gte: params.dateFrom, lte: params.dateTo }, ...buildStatusWhere(params.status) }
  const [rows, total] = await prisma.$transaction([
    prisma.mobileUser.findMany({ where, include: REGISTERED_CUSTOMER_INCLUDE, orderBy: { createdAt: 'asc' }, skip, take: params.pageSize }),
    prisma.mobileUser.count({ where }),
  ])
  return { rows: mapRegisteredCustomerRows(rows), total }
}

export async function queryRegistrationsByBranch(params: { dateFrom: Date; dateTo: Date; page: number; pageSize: number }) {
  const skip = (params.page - 1) * params.pageSize
  const where = { context: 'MOBILE_BANKING' as const, createdAt: { gte: params.dateFrom, lte: params.dateTo } }

  const branchCounts = await prisma.mobileUser.groupBy({
    by: ['registeredAtBranchId'],
    where,
    _count: { id: true },
  })
  const countMap = Object.fromEntries(
    branchCounts.map((b: any) => [b.registeredAtBranchId ?? '__none__', b._count.id])
  )

  const [rows, total] = await prisma.$transaction([
    prisma.mobileUser.findMany({
      where,
      include: REGISTERED_CUSTOMER_INCLUDE,
      orderBy: { registeredAtBranch: { name: 'asc' } },
      skip,
      take: params.pageSize,
    }),
    prisma.mobileUser.count({ where }),
  ])

  const mapped = rows.map((row: any) => ({
    branch: row.registeredAtBranch?.name ?? '—',
    registeredAt: row.createdAt,
    accountNumber: row.accounts?.[0]?.accountNumber ?? '—',
    customerCount: countMap[row.registeredAtBranchId ?? '__none__'] ?? 0,
    smsAlert: row.smsNotifications ?? false,
    kycUpdatedOn: row.kyc?.kycVerifiedAt ?? null,
    status: row.isActive && !row.isBlocked ? 'ACTIVE' : 'DEACTIVATED',
  }))

  return { rows: mapped, total }
}
