import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/prisma', () => ({
  prisma: {
    mobileDevice: { findFirst: vi.fn(), update: vi.fn() },
    deviceSession: { updateMany: vi.fn() },
    $transaction: vi.fn().mockImplementation(async (ops: any[]) => {
      for (const op of ops) await op;
    }),
  },
}))

vi.mock('@/lib/graphql/pubsub', () => ({
  pubsub: { publish: vi.fn() },
  EVENTS: { DEVICE_APPROVAL_STATUS: 'DEVICE_APPROVAL_STATUS' },
}))

import { prisma } from '@/lib/db/prisma'
// Use the actual export name from the grep above:
import { mobileResolvers } from '@/lib/graphql/schema/resolvers/mobile'

const secondaryCallerContext = {
  userId: 42,
  deviceId: 'device-secondary',
}

const primaryCallerContext = {
  userId: 42,
  deviceId: 'device-primary',
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(prisma.deviceSession.updateMany).mockResolvedValue({ count: 1 } as any)
})

describe('revokeMyDevice — primary-device target guard', () => {
  it('throws FORBIDDEN when a secondary device tries to revoke the primary device', async () => {
    vi.mocked(prisma.mobileDevice.findFirst)
      .mockResolvedValueOnce({ id: 1, deviceId: 'device-primary', isPrimary: true } as any)
      .mockResolvedValueOnce(null) // callerIsPrimary → not primary

    await expect(
      mobileResolvers.Mutation.revokeMyDevice(
        {},
        { deviceId: 'device-primary' },
        secondaryCallerContext as any
      )
    ).rejects.toMatchObject({
      extensions: { code: 'FORBIDDEN' },
    })

    expect(vi.mocked(prisma.deviceSession.updateMany)).not.toHaveBeenCalled()
  })

  it('allows a secondary device to revoke another secondary device', async () => {
    vi.mocked(prisma.mobileDevice.findFirst)
      .mockResolvedValueOnce({ id: 2, deviceId: 'device-other-secondary', isPrimary: false } as any)

    const result = await mobileResolvers.Mutation.revokeMyDevice(
      {},
      { deviceId: 'device-other-secondary' },
      secondaryCallerContext as any
    )

    expect(result).toBe(true)
    expect(vi.mocked(prisma.deviceSession.updateMany)).toHaveBeenCalledTimes(1)
  })

  it('allows the primary device to revoke a different primary device registration', async () => {
    // primaryCallerContext.deviceId === 'device-primary'
    // We revoke 'device-primary-old' — a different device that also has isPrimary: true
    vi.mocked(prisma.mobileDevice.findFirst)
      .mockResolvedValueOnce({ id: 1, deviceId: 'device-primary-old', isPrimary: true } as any) // target lookup
      .mockResolvedValueOnce({ id: 3 } as any) // callerIsPrimary → is primary

    const result = await mobileResolvers.Mutation.revokeMyDevice(
      {},
      { deviceId: 'device-primary-old' },
      primaryCallerContext as any
    )

    expect(result).toBe(true)
    expect(vi.mocked(prisma.deviceSession.updateMany)).toHaveBeenCalledTimes(1)
  })
})
