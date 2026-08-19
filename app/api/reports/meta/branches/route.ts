import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { prisma } from '@/lib/db/prisma'

export async function GET(request: NextRequest) {
  const user = await requireAuth(request)
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const branches = await prisma.branchLocation.findMany({
    where: { isActive: true },
    select: { id: true, name: true, branchCode: true },
    orderBy: { name: 'asc' },
  })

  return NextResponse.json({ branches })
}
