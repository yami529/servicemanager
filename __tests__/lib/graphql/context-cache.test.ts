import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/lib/db/prisma', () => ({
  prisma: {
    adminWebUser: { findUnique: vi.fn() },
    deviceSession: { findUnique: vi.fn(), update: vi.fn() },
  },
}))

vi.mock('@/lib/db/rls', () => ({
  setRLSContext: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/lib/graphql/dataloaders', () => ({
  createDataLoaders: vi.fn().mockReturnValue({}),
}))

vi.mock('@/lib/auth/jwt', () => ({
  extractTokenFromHeader: vi.fn(),
  verifyToken: vi.fn(),
}))

import { createGraphQLContext } from '@/lib/graphql/context'
import { prisma } from '@/lib/db/prisma'
import { verifyToken } from '@/lib/auth/jwt'

const mockAdminUser = {
  id: 1,
  email: 'admin@test.com',
  isActive: true,
  roleId: 2,
  name: 'Test Admin',
}

function makeFakeRequest(token: string) {
  return {
    headers: {
      get: (name: string) => (name === 'cookie' ? `admin_token=${token}` : null),
    },
    cookies: { get: (name: string) => (name === 'admin_token' ? { value: token } : undefined) },
  }
}

describe('admin context cache', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(verifyToken).mockReturnValue({
      userId: 1,
      context: 'ADMIN_WEB',
    } as any)
    vi.mocked(prisma.adminWebUser.findUnique).mockResolvedValue(mockAdminUser as any)
  })

  it('calls findUnique on first request', async () => {
    await createGraphQLContext({ req: makeFakeRequest('token-a') })
    expect(prisma.adminWebUser.findUnique).toHaveBeenCalledTimes(1)
  })

  it('does NOT call findUnique on second request with same token within TTL', async () => {
    await createGraphQLContext({ req: makeFakeRequest('token-b') })
    await createGraphQLContext({ req: makeFakeRequest('token-b') })
    expect(prisma.adminWebUser.findUnique).toHaveBeenCalledTimes(1)
  })

  it('calls findUnique again after TTL expires', async () => {
    vi.useFakeTimers()
    await createGraphQLContext({ req: makeFakeRequest('token-c') })
    vi.advanceTimersByTime(31_000)
    await createGraphQLContext({ req: makeFakeRequest('token-c') })
    expect(prisma.adminWebUser.findUnique).toHaveBeenCalledTimes(2)
    vi.useRealTimers()
  })
})
