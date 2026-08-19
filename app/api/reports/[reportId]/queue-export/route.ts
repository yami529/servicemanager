import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { hasPermission } from '@/lib/auth/acl'
import { REPORT_DEFINITIONS } from '@/lib/reports/definitions'
import { prisma } from '@/lib/db/prisma'

const requiredPermission: Record<string, { resource: string; action: string }> = {
  registrations: { resource: 'mobile_users', action: 'read' },
  transactions:  { resource: 'transactions',  action: 'read' },
  exceptions:    { resource: 'admin_users',   action: 'read' },
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ reportId: string }> }
) {
  const { reportId } = await params

  const user = await requireAuth(request)
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const definition = REPORT_DEFINITIONS.find((d) => d.slug === reportId)
  if (!definition) {
    return NextResponse.json({ error: 'Report not found' }, { status: 404 })
  }

  const perm = requiredPermission[definition.category]
  if (perm) {
    const allowed = await hasPermission(user.userId, perm.resource, perm.action)
    if (!allowed) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
  }

  const body = await request.json().catch(() => ({}))
  const { filters, format } = body

  if (!format || !['xlsx', 'pdf'].includes(format)) {
    return NextResponse.json({ error: 'Invalid format' }, { status: 400 })
  }

  // Validate required filters
  for (const filter of definition.filters) {
    if (filter.required && !filters?.[filter.key]) {
      return NextResponse.json(
        { error: `Missing required filter: ${filter.label}` },
        { status: 400 }
      )
    }
  }

  const job = await prisma.backgroundJob.create({
    data: {
      type: 'REPORT_EXPORT',
      priority: 0,
      maxAttempts: 2,
      payload: {
        reportId,
        format,
        filters: filters || {},
        adminId: user.userId,
        adminEmail: user.username,
      },
    },
  })

  return NextResponse.json({ jobId: job.id })
}
