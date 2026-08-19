import { REPORT_DEFINITIONS } from '@/lib/reports/definitions'
import { runReportForExport } from '@/lib/reports/queries'
import { buildReportExcel } from '@/lib/reports/export/excel'
import { buildReportPDF } from '@/lib/reports/export/pdf'
import { renderChartToPNG } from '@/lib/charts/render-server'
import { minioClient, BUCKETS } from '@/lib/storage/minio'
import { emailService } from '@/lib/services/email'
import { prisma } from '@/lib/db/prisma'

export async function handleReportExport(job: any): Promise<void> {
  const { reportId, format, filters, adminEmail } = job.payload

  const definition = REPORT_DEFINITIONS.find((d) => d.slug === reportId)
  if (!definition) throw new Error(`Unknown report: ${reportId}`)

  const EXPORT_CAP = format === 'xlsx' ? 20_000 : 5_000

  const rawRows = await runReportForExport(reportId, { ...filters, take: EXPORT_CAP + 1 })
  if (rawRows.length > EXPORT_CAP) {
    throw new Error(
      `Result set too large for background export (>${EXPORT_CAP} rows). Narrow your date range.`
    )
  }
  const rows = rawRows.slice(0, EXPORT_CAP)

  const chartImageBuffer = definition.chartConfig
    ? await renderChartToPNG(rows, definition.chartConfig)
    : undefined

  const buffer =
    format === 'xlsx'
      ? await buildReportExcel(definition, rows, definition.chartConfig)
      : await buildReportPDF(definition, rows, chartImageBuffer)

  const objectName = `${reportId}/${job.id}.${format}`
  await minioClient.putObject(
    BUCKETS.REPORTS_EXPORTS,
    objectName,
    buffer,
    buffer.length,
    {
      'Content-Type':
        format === 'xlsx'
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'application/pdf',
    }
  )

  const expirySeconds = 24 * 60 * 60
  const downloadUrl = await minioClient.presignedGetObject(
    BUCKETS.REPORTS_EXPORTS,
    objectName,
    expirySeconds
  )
  const expiresAt = new Date(Date.now() + expirySeconds * 1000).toISOString()

  await prisma.backgroundJob.update({
    where: { id: job.id },
    data: { payload: { ...job.payload, downloadUrl, expiresAt } },
  })

  const contentType = format === 'xlsx' ? 'Excel spreadsheet' : 'PDF document'
  await emailService.sendEmail({
    to: adminEmail,
    subject: `Your report is ready: ${definition.name}`,
    html: `
      <p>Your requested report <strong>${definition.name}</strong> (${contentType}) has been generated.</p>
      <p><a href="${downloadUrl}">Click here to download</a></p>
      <p><em>This link expires in 24 hours.</em></p>
    `,
  })
}
