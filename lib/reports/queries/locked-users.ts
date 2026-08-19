import { prisma } from '@/lib/db/prisma'

export async function queryLockedUsers(params: {
  dateFrom?: Date
  dateTo?: Date
  branchId?: string
  page: number
  pageSize: number
}) {
  const skip = (params.page - 1) * params.pageSize

  const where: any = {
    isBlocked: true,
  }

  if (params.dateFrom || params.dateTo) {
    where.blockedAt = {}
    if (params.dateFrom) where.blockedAt.gte = params.dateFrom
    if (params.dateTo) where.blockedAt.lte = params.dateTo
  }

  if (params.branchId) {
    where.registeredAtBranchId = params.branchId
  }

  const [rows, total] = await prisma.$transaction([
    prisma.mobileUser.findMany({
      where,
      select: {
        id: true,
        customerNumber: true,
        phoneNumber: true,
        isBlocked: true,
        blockedAt: true,
        blockedBy: true,
        blockReason: true,
        failedLoginAttempts: true,
        registeredAtBranchId: true,
        profile: { select: { firstName: true, lastName: true } },
        registeredAtBranch: { select: { name: true } },
      },
      orderBy: { blockedAt: 'desc' },
      skip,
      take: params.pageSize,
    }),
    prisma.mobileUser.count({ where }),
  ])

  return {
    rows: rows.map((r: any) => ({
      profileName: r.profile
        ? `${r.profile.firstName ?? ''} ${r.profile.lastName ?? ''}`.trim()
        : r.customerNumber ?? '—',
      customerNumber: r.customerNumber ?? '—',
      phoneNumber: r.phoneNumber ?? '—',
      branch: r.registeredAtBranch?.name ?? r.registeredAtBranchId ?? '—',
      blockedAt: r.blockedAt,
      blockedBy: r.blockedBy ? String(r.blockedBy) : '—',
      blockReason: r.blockReason ?? '—',
      failedLoginAttempts: r.failedLoginAttempts,
    })),
    total,
  }
}
