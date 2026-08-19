import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/prisma', () => ({
  prisma: {
    $transaction: vi.fn(),
    deviceSession: {
      findUnique: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    mobileDevice: { findFirst: vi.fn() },
    deviceLoginAttempt: { create: vi.fn() },
  },
}))

vi.mock('jsonwebtoken', () => ({
  default: {
    verify: vi.fn(),
    sign: vi.fn().mockReturnValue('new-token'),
  },
}))

import { prisma } from '@/lib/db/prisma'
import { tokenRotationResolvers } from '@/lib/graphql/schema/resolvers/tokenRotation'
import jwt from 'jsonwebtoken'

const mockUser = {
  id: 42,
  username: 'alice',
  phoneNumber: '+265123',
  context: 'MOBILE_BANKING',
  isActive: true,
}

const mockSession = {
  id: 1,
  isActive: true,
  expiresAt: new Date(Date.now() + 86400000),
  ipAddress: '1.2.3.4',
  userAgent: 'TestDevice',
  mobileUser: mockUser,
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(jwt.verify).mockReturnValue({ userId: 42 } as any)
  vi.mocked(prisma.deviceSession.findUnique).mockResolvedValue(mockSession as any)
  vi.mocked(prisma.mobileDevice.findFirst).mockResolvedValue({ id: 10, isActive: true } as any)
  vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => fn(prisma))
  vi.mocked(prisma.deviceSession.update).mockResolvedValue({} as any)
  vi.mocked(prisma.deviceSession.create).mockResolvedValue({} as any)
  vi.mocked(prisma.deviceLoginAttempt.create).mockResolvedValue({} as any)
})

describe('secureRotateUserToken — transaction atomicity', () => {
  it('executes revoke and create inside a single prisma.$transaction call', async () => {
    const result = await tokenRotationResolvers.Mutation.secureRotateUserToken(
      {},
      { input: { currentToken: 'old-token', deviceId: 'dev-1' } }
    )

    expect(result.success).toBe(true)
    expect(vi.mocked(prisma.deviceSession.update)).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1 },
        data: expect.objectContaining({ isActive: false }),
      })
    )
    expect(vi.mocked(prisma.deviceSession.create)).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ isActive: true, deviceId: 'dev-1' }),
      })
    )
    expect(vi.mocked(prisma.$transaction)).toHaveBeenCalledTimes(1)
  })

  it('returns success:false without calling $transaction when session is already revoked', async () => {
    vi.mocked(prisma.deviceSession.findUnique).mockResolvedValue({
      ...mockSession,
      isActive: false,
    } as any)

    const result = await tokenRotationResolvers.Mutation.secureRotateUserToken(
      {},
      { input: { currentToken: 'old-token', deviceId: 'dev-1' } }
    )

    expect(result.success).toBe(false)
    expect(vi.mocked(prisma.$transaction)).not.toHaveBeenCalled()
  })
})
