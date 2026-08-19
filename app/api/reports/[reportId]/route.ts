import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth/middleware'
import { hasPermission } from '@/lib/auth/acl'
import { REPORT_DEFINITIONS } from '@/lib/reports/definitions'
import { runReport } from '@/lib/reports/queries'
import { buildReportExcel } from '@/lib/reports/export/excel'
import { buildReportPDF } from '@/lib/reports/export/pdf'
import { renderChartToPNG } from '@/lib/charts/render-server'

const requiredPermission: Record<string, { resource: string; action: string }> = {
  registrations: { resource: 'mobile_users', action: 'read' },
  transactions:  { resource: 'transactions',  action: 'read' },
  exceptions:    { resource: 'admin_users',   action: 'read' },
}

// Simple in-memory rate limiter: 10 requests per minute per user
const rateLimitMap = new Map<string, { count: number; resetAt: number }>()

function checkRateLimit(userId: number): boolean {
  const key = String(userId)
  const now = Date.now()
  const entry = rateLimitMap.get(key)
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + 60_000 })
    return true
  }
  if (entry.count >= 10) return false
  entry.count++
  return true
}

function parseDate(value: string | null): Date | undefined {
  if (!value) return undefined
  const d = new Date(value)
  return isNaN(d.getTime()) ? undefined : d
}

function sanitizeFilename(name: string): string {
  // Replace em-dashes, en-dashes, and other non-ASCII with ASCII equivalents
  return name
    .replace(/[—–]/g, '-')   // em-dash, en-dash → hyphen
    .replace(/[\"]/g, '')   // remove quotes
    .replace(/[^\x20-\x7E]/g, '') // strip any remaining non-ASCII
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ reportId: string }> }
) {
  const { reportId } = await params

  const user = await requireAuth(request)
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!checkRateLimit(user.userId)) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 })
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

  const { searchParams } = new URL(request.url)
  const format = searchParams.get('format') || 'json'
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10))
  const pageSize = Math.min(500, Math.max(1, parseInt(searchParams.get('pageSize') || '100', 10)))

  // Build filter params from definition
  const filterParams: Record<string, any> = { page, pageSize }
  for (const filter of definition.filters) {
    const value = searchParams.get(filter.key)
    if (filter.type === 'date') {
      const date = parseDate(value)
      if (filter.required && !date) {
        return NextResponse.json(
          { error: `Missing required filter: ${filter.label}` },
          { status: 400 }
        )
      }
      if (date) filterParams[filter.key] = date
    } else {
      if (filter.required && !value) {
        return NextResponse.json(
          { error: `Missing required filter: ${filter.label}` },
          { status: 400 }
        )
      }
      if (value) filterParams[filter.key] = value
    }
  }

  // Set default date range if not provided
  if (!filterParams.dateFrom && definition.filters.some((f) => f.key === 'dateFrom')) {
    const d = new Date()
    d.setDate(d.getDate() - 30)
    filterParams.dateFrom = d
  }
  if (!filterParams.dateTo && definition.filters.some((f) => f.key === 'dateTo')) {
    filterParams.dateTo = new Date()
  }

  // For export formats use the full cap as page size so all rows are fetched in one shot.
  // For JSON, respect the caller's page/pageSize (already in filterParams).
  if (format === 'xlsx') {
    filterParams.page = 1
    filterParams.pageSize = 50_000
  } else if (format === 'pdf') {
    filterParams.page = 1
    filterParams.pageSize = 10_000
  }

  try {
    const { rows, total } = await runReport(reportId, filterParams)

    if (format === 'json') {
      return NextResponse.json({
        rows,
        total,
        page,
        pageSize,
        pages: Math.ceil(total / pageSize),
      })
    }

    const exportCap = format === 'xlsx' ? 50_000 : 10_000
    if (total > exportCap) {
      return NextResponse.json(
        { error: 'Result set too large for synchronous export.', canQueue: true },
        { status: 400 }
      )
    }

    const chartImageBuffer = definition.chartConfig
      ? await renderChartToPNG(rows, definition.chartConfig)
      : undefined

    if (format === 'xlsx') {
      const buf = await buildReportExcel(definition, rows, definition.chartConfig)
      return new Response(buf as any, {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${sanitizeFilename(definition.name)}.xlsx"`,
        },
      })
    }

    if (format === 'pdf') {
      const buf = await buildReportPDF(definition, rows, chartImageBuffer)
      return new Response(buf as any, {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${sanitizeFilename(definition.name)}.pdf"`,
        },
      })
    }

    return NextResponse.json({ error: 'Invalid format' }, { status: 400 })
  } catch (error: any) {
    console.error(`[Reports API] Error running report ${reportId}:`, error)
    return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 })
  }
}
