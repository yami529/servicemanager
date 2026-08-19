import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { prisma } from '@/lib/db/prisma'
import { REPORT_DEFINITIONS } from '@/lib/reports/definitions'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params

  const user = await requireAuth(request)
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const job = await prisma.backgroundJob.findUnique({ where: { id: jobId } })
  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 })
  }

  const payload = job.payload as Record<string, any>
  if (payload.adminId !== user.userId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const definition = REPORT_DEFINITIONS.find((d) => d.slug === payload.reportId)

  return NextResponse.json({
    jobId: job.id,
    status: job.status,
    reportName: definition?.name || payload.reportId,
    format: payload.format,
    downloadUrl: payload.downloadUrl ?? null,
    expiresAt: payload.expiresAt ?? null,
    error: job.lastError ?? null,
    createdAt: job.createdAt,
  })
}
