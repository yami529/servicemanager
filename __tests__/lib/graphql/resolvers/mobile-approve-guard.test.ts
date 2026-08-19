import { describe, it, expect, vi, beforeEach } from 'vitest'
import { GraphQLError } from 'graphql'

vi.mock('@/lib/db/prisma', () => ({
  prisma: {
    $transaction: vi.fn(),
    mobileDevice: {
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}))

vi.mock('@/lib/graphql/pubsub', () => ({
  pubsub: { publish: vi.fn() },
  EVENTS: { DEVICE_APPROVAL_STATUS: 'DEVICE_APPROVAL_STATUS' },
}))

vi.mock('@/lib/services/push-notification', () => ({
  PushNotificationService: {
    send: vi.fn().mockResolvedValue(null),
    sendNewDeviceLoginAttempt: vi.fn().mockResolvedValue(null),
  },
}))

import { prisma } from '@/lib/db/prisma'
import { mobileResolvers } from '@/lib/graphql/schema/resolvers/mobile'

const authenticatedContext = {
  mobileUser: { id: 42 },
  userId: 42,
  deviceId: 'device-primary',
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('approveMyDevice — primary-device guard', () => {
  it('throws FORBIDDEN when caller is not the primary device', async () => {
    // callerDevice lookup returns null (not primary)
    vi.mocked(prisma.mobileDevice.findFirst).mockResolvedValueOnce(null)

    await expect(
      mobileResolvers.Mutation.approveMyDevice(
        {},
        { deviceId: 'device-pending' },
        authenticatedContext as any
      )
    ).rejects.toThrow(GraphQLError)

    vi.mocked(prisma.mobileDevice.findFirst).mockResolvedValueOnce(null)

    await expect(
      mobileResolvers.Mutation.approveMyDevice(
        {},
        { deviceId: 'device-pending' },
        authenticatedContext as any
      )
    ).rejects.toMatchObject({
      extensions: { code: 'FORBIDDEN' },
    })
  })

  it('proceeds when caller is the primary device', async () => {
    vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => fn(prisma))
    vi.mocked(prisma.mobileDevice.update).mockResolvedValue({} as any)
    vi.mocked(prisma.mobileDevice.findFirst)
      .mockResolvedValueOnce({ id: 1 } as any)   // callerDevice guard → primary found
      .mockResolvedValueOnce({ id: 2 } as any)   // pendingDevice lookup inside tx
      .mockResolvedValueOnce({ id: 1 } as any)   // primary check inside tx → exists

    await expect(
      mobileResolvers.Mutation.approveMyDevice(
        {},
        { deviceId: 'device-pending' },
        authenticatedContext as any
      )
    ).resolves.toBe(true)
  })
})
