import { describe, it, expect, vi, beforeEach } from 'vitest'

const getActiveCoreServiceMock = vi.fn()
const getBalanceMock = vi.fn()
const getTransactionsMock = vi.fn()
const hasPermissionMock = vi.fn()

vi.mock('@/lib/services/core-banking', () => ({
  getActiveCoreService: () => ({
    getBalance: getBalanceMock,
    getTransactions: getTransactionsMock,
  }),
}))

vi.mock('@/lib/auth/acl', () => ({
  hasPermission: (...args: any[]) => hasPermissionMock(...args),
}))

vi.mock('@/lib/services/configuration-service', () => ({
  ConfigurationService: {
    getMiniStatementLimit: vi.fn().mockResolvedValue(10),
    getRegion: vi.fn().mockResolvedValue('MWI'),
  },
}))

vi.mock('@/lib/config/region-config', () => ({
  getRegionCurrency: vi.fn().mockReturnValue('MWK'),
}))

vi.mock('@/lib/services/transactions/transaction-service', () => ({
  TransactionService: {
    syncMiniStatementTransactions: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/lib/events/account-events', () => ({
  accountEvents: {
    emit: vi.fn(),
  },
  AccountEvent: {},
}))

vi.mock('@/lib/db/prisma', () => ({
  prisma: {
    mobileUserAccount: {
      findFirst: vi.fn(),
    },
    fdhTransaction: {
      findMany: vi.fn(),
    },
  },
}))

import { transactionResolvers } from '@/lib/graphql/schema/resolvers/transaction'
import { prisma } from '@/lib/db/prisma'
import { MobileUserContext } from '@prisma/client'

const mockMobileUserAccount = prisma.mobileUserAccount as any
const mockFdhTransaction = prisma.fdhTransaction as any

function makeContext(overrides: any = {}) {
  return {
    userId: undefined,
    adminUserId: undefined,
    mobileUser: undefined,
    adminUser: undefined,
    loaders: {},
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  getBalanceMock.mockResolvedValue({ data: { workingBalance: '1000' } })
  getTransactionsMock.mockResolvedValue({
    ok: true,
    data: { transactions: [] },
  })
  mockFdhTransaction.findMany.mockResolvedValue([])
})

describe('accountTransactions resolver ownership/authorization', () => {
  it('allows admin with transactions:read permission', async () => {
    hasPermissionMock.mockResolvedValue(true)
    mockMobileUserAccount.findFirst.mockResolvedValue({
      id: 1,
      mobileUserId: 99,
      context: MobileUserContext.MOBILE_BANKING,
    })

    const result = await transactionResolvers.Query.accountTransactions(
      null,
      { accountNumber: '1000000001' },
      makeContext({ adminUserId: 1 })
    )

    expect(hasPermissionMock).toHaveBeenCalledWith(1, 'transactions', 'read')
    expect(getTransactionsMock).toHaveBeenCalledWith('1000000001')
    expect(result.status).toBe('success')
  })

  it('rejects admin without transactions:read permission', async () => {
    hasPermissionMock.mockResolvedValue(false)

    await expect(
      transactionResolvers.Query.accountTransactions(
        null,
        { accountNumber: '1000000001' },
        makeContext({ adminUserId: 1 })
      )
    ).rejects.toThrow('Permission denied: transactions:read')

    expect(getTransactionsMock).not.toHaveBeenCalled()
  })

  it('allows mobile user who owns the account', async () => {
    mockMobileUserAccount.findFirst.mockResolvedValueOnce({
      id: 1,
      mobileUserId: 42,
      context: MobileUserContext.MOBILE_BANKING,
    })

    const result = await transactionResolvers.Query.accountTransactions(
      null,
      { accountNumber: '1000000001' },
      makeContext({ mobileUser: { id: 42 } })
    )

    expect(mockMobileUserAccount.findFirst).toHaveBeenCalledWith({
      where: { accountNumber: '1000000001', mobileUserId: 42 },
      select: { id: true },
    })
    expect(getTransactionsMock).toHaveBeenCalledWith('1000000001')
    expect(result.status).toBe('success')
  })

  it('rejects mobile user who does not own the account', async () => {
    mockMobileUserAccount.findFirst.mockResolvedValueOnce(null)

    await expect(
      transactionResolvers.Query.accountTransactions(
        null,
        { accountNumber: '1000000001' },
        makeContext({ mobileUser: { id: 99 } })
      )
    ).rejects.toThrow("You do not have access to this account's transactions")

    expect(getTransactionsMock).not.toHaveBeenCalled()
  })

  it('rejects unauthenticated caller', async () => {
    await expect(
      transactionResolvers.Query.accountTransactions(
        null,
        { accountNumber: '1000000001' },
        makeContext()
      )
    ).rejects.toThrow('Authentication required')
  })
})
