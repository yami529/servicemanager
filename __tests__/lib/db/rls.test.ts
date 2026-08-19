import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/prisma', () => ({
  prisma: {
    $executeRaw: vi.fn().mockResolvedValue(1),
  },
}))

import { setRLSContext } from '@/lib/db/rls'
import { prisma } from '@/lib/db/prisma'

describe('setRLSContext', () => {
  beforeEach(() => vi.clearAllMocks())

  it('executes exactly one raw query (not two)', async () => {
    await setRLSContext(7, 3)
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1)
  })
})
