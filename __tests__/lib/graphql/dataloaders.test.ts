import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/prisma', () => ({
  prisma: {
    mobileUserProfile: { findMany: vi.fn() },
    mobileUserAccount: { findMany: vi.fn() },
    mobileUserKYC: { findMany: vi.fn() },
    adminWebUser: { findMany: vi.fn() },
  },
}))

import { createDataLoaders } from '@/lib/graphql/dataloaders'
import { prisma } from '@/lib/db/prisma'

describe('profileByUserId', () => {
  beforeEach(() => vi.clearAllMocks())

  it('batches two loads into one DB call', async () => {
    vi.mocked(prisma.mobileUserProfile.findMany).mockResolvedValue([
      { id: 1, mobileUserId: 10, firstName: 'Alice' } as any,
      { id: 2, mobileUserId: 20, firstName: 'Bob' } as any,
    ])
    const loaders = createDataLoaders()
    const [p1, p2] = await Promise.all([
      loaders.profileByUserId.load(10),
      loaders.profileByUserId.load(20),
    ])
    expect(prisma.mobileUserProfile.findMany).toHaveBeenCalledTimes(1)
    expect(p1).toMatchObject({ mobileUserId: 10 })
    expect(p2).toMatchObject({ mobileUserId: 20 })
  })

  it('returns null for missing key', async () => {
    vi.mocked(prisma.mobileUserProfile.findMany).mockResolvedValue([])
    const loaders = createDataLoaders()
    expect(await loaders.profileByUserId.load(999)).toBeNull()
  })
})

describe('primaryAccountByUserId', () => {
  beforeEach(() => vi.clearAllMocks())

  it('batches two loads into one DB call', async () => {
    vi.mocked(prisma.mobileUserAccount.findMany).mockResolvedValue([
      { id: 1, mobileUserId: 10, isPrimary: true, isActive: true } as any,
      { id: 2, mobileUserId: 20, isPrimary: true, isActive: true } as any,
    ])
    const loaders = createDataLoaders()
    const [a1, a2] = await Promise.all([
      loaders.primaryAccountByUserId.load(10),
      loaders.primaryAccountByUserId.load(20),
    ])
    expect(prisma.mobileUserAccount.findMany).toHaveBeenCalledTimes(1)
    expect(a1).toMatchObject({ mobileUserId: 10 })
    expect(a2).toMatchObject({ mobileUserId: 20 })
  })

  it('returns null when no primary account exists', async () => {
    vi.mocked(prisma.mobileUserAccount.findMany).mockResolvedValue([])
    const loaders = createDataLoaders()
    expect(await loaders.primaryAccountByUserId.load(10)).toBeNull()
  })
})

describe('adminUserById', () => {
  beforeEach(() => vi.clearAllMocks())

  it('batches two loads into one DB call', async () => {
    vi.mocked(prisma.adminWebUser.findMany).mockResolvedValue([
      { id: 5, name: 'Admin A' } as any,
      { id: 6, name: 'Admin B' } as any,
    ])
    const loaders = createDataLoaders()
    const [a1, a2] = await Promise.all([
      loaders.adminUserById.load(5),
      loaders.adminUserById.load(6),
    ])
    expect(prisma.adminWebUser.findMany).toHaveBeenCalledTimes(1)
    expect(a1).toMatchObject({ id: 5 })
    expect(a2).toMatchObject({ id: 6 })
  })

  it('returns null for missing key', async () => {
    vi.mocked(prisma.adminWebUser.findMany).mockResolvedValue([])
    const loaders = createDataLoaders()
    expect(await loaders.adminUserById.load(999)).toBeNull()
  })
})

describe('accountsByUserId', () => {
  beforeEach(() => vi.clearAllMocks())

  it('batches two loads and returns arrays grouped by userId', async () => {
    vi.mocked(prisma.mobileUserAccount.findMany).mockResolvedValue([
      { id: 1, mobileUserId: 10 } as any,
      { id: 2, mobileUserId: 10 } as any,
      { id: 3, mobileUserId: 20 } as any,
    ])
    const loaders = createDataLoaders()
    const [accs10, accs20] = await Promise.all([
      loaders.accountsByUserId.load(10),
      loaders.accountsByUserId.load(20),
    ])
    expect(prisma.mobileUserAccount.findMany).toHaveBeenCalledTimes(1)
    expect(accs10).toHaveLength(2)
    expect(accs20).toHaveLength(1)
  })

  it('returns empty array for userId with no accounts', async () => {
    vi.mocked(prisma.mobileUserAccount.findMany).mockResolvedValue([])
    const loaders = createDataLoaders()
    expect(await loaders.accountsByUserId.load(999)).toEqual([])
  })
})

describe('kycWithWalletTierByUserId', () => {
  beforeEach(() => vi.clearAllMocks())

  it('batches two loads into one DB call', async () => {
    vi.mocked(prisma.mobileUserKYC.findMany).mockResolvedValue([
      { id: 1, mobileUserId: 10, walletTier: { id: 1, name: 'Basic' } } as any,
      { id: 2, mobileUserId: 20, walletTier: null } as any,
    ])
    const loaders = createDataLoaders()
    const [k10, k20] = await Promise.all([
      loaders.kycWithWalletTierByUserId.load(10),
      loaders.kycWithWalletTierByUserId.load(20),
    ])
    expect(prisma.mobileUserKYC.findMany).toHaveBeenCalledTimes(1)
    expect(k10?.walletTier?.name).toBe('Basic')
    expect(k20?.walletTier).toBeNull()
  })

  it('returns null when no KYC record exists', async () => {
    vi.mocked(prisma.mobileUserKYC.findMany).mockResolvedValue([])
    const loaders = createDataLoaders()
    expect(await loaders.kycWithWalletTierByUserId.load(999)).toBeNull()
  })
})
