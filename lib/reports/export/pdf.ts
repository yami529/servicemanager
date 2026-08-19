import {
  BRAND_COLORS,
  createPDFDocument,
  drawBrandFooter,
  drawBrandHeader,
} from '@/lib/services/pdf/pdf-document'
import { ReportDefinition } from '../definitions'

export async function buildReportPDF(
  definition: ReportDefinition,
  rows: Record<string, any>[],
  chartImageBuffer?: Buffer
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const doc = createPDFDocument({ size: 'A4', layout: 'landscape', margin: 30 })
      const buffers: Buffer[] = []

      doc.on('data', buffers.push.bind(buffers))
      doc.on('end', () => resolve(Buffer.concat(buffers)))
      doc.on('error', reject)

      const generatedAt = new Date().toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })

      // Header - shared FDH brand header (logo + title), matching the PDFs
      // the mobile app generates
      const headerBottom = drawBrandHeader(
        doc,
        definition.name,
        `UAT Ref: ${definition.uatRef} | Generated: ${generatedAt}`
      )

      let currentY = headerBottom

      // Chart image
      if (chartImageBuffer) {
        const chartWidth = doc.page.width - 60
        const chartHeight = 220
        doc.image(chartImageBuffer, 30, currentY, { width: chartWidth, height: chartHeight })
        currentY += chartHeight + 20
      }

      // Table setup
      const tableTop = currentY
      const rowHeight = 18
      const colCount = definition.columns.length
      const pageWidth = doc.page.width - 60
      const colWidth = pageWidth / colCount
      // Reserve room for the brand footer (drawn at page.height - 64)
      const availableHeight = doc.page.height - tableTop - 80
      const maxRowsPerPage = Math.floor(availableHeight / rowHeight)

      let rowCount = 0

      // Header row background
      doc.rect(30, tableTop - 2, pageWidth, rowHeight).fill(BRAND_COLORS.tableHeaderBg)
      doc.fillColor('#FFFFFF').font('DejaVuSans-Bold').fontSize(9)

      definition.columns.forEach((col, i) => {
        const x = 30 + i * colWidth
        doc.text(col.label, x + 4, tableTop + 2, { width: colWidth - 8, ellipsis: true })
      })

      currentY = tableTop + rowHeight
      doc.fillColor('#000000').font('DejaVuSans').fontSize(8)

      for (const row of rows) {
        if (rowCount > 0 && rowCount % maxRowsPerPage === 0) {
          doc.addPage()
          currentY = 50
          // Repeat header on new page
          doc.rect(30, currentY - 2, pageWidth, rowHeight).fill(BRAND_COLORS.tableHeaderBg)
          doc.fillColor('#FFFFFF').font('DejaVuSans-Bold').fontSize(9)
          definition.columns.forEach((col, i) => {
            const x = 30 + i * colWidth
            doc.text(col.label, x + 4, currentY + 2, { width: colWidth - 8, ellipsis: true })
          })
          currentY += rowHeight
          doc.fillColor('#000000').font('DejaVuSans').fontSize(8)
        }

        // Alternating row background
        if (rowCount % 2 === 0) {
          doc.rect(30, currentY - 2, pageWidth, rowHeight).fill(BRAND_COLORS.boxBg)
        }
        doc.fillColor('#000000')

        definition.columns.forEach((col, i) => {
          const x = 30 + i * colWidth
          let value = row[col.key]
          if (value == null) value = '—'
          else if (col.type === 'amount' && typeof value === 'number') value = value.toLocaleString('en-MW', { minimumFractionDigits: 2 })
          else if (col.type === 'date' && value instanceof Date) value = value.toLocaleString('en-GB')
          else if (col.type === 'boolean') value = value ? 'Yes' : 'No'
          else value = String(value)

          const align = col.align === 'right' ? 'right' : col.align === 'center' ? 'center' : 'left'
          doc.text(String(value), x + 4, currentY + 2, {
            width: colWidth - 8,
            align,
            ellipsis: true,
          })
        })

        currentY += rowHeight
        rowCount++
      }

      // Shared FDH footer on the last page
      drawBrandFooter(doc)

      doc.end()
    } catch (error) {
      reject(error)
    }
  })
}
