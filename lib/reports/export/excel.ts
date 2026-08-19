import XlsxPopulate from 'xlsx-populate'
import XLSXChart from 'xlsx-chart'
import { ReportDefinition, ChartConfig } from '../definitions'
import { buildSeriesData, aggregateCount, aggregateNumeric } from '@/lib/charts/build-option'

function mapChartType(type: string): string {
  switch (type) {
    case 'bar':
      return 'column'
    case 'line':
      return 'line'
    case 'area':
      return 'area'
    case 'pie':
      return 'pie'
    case 'donut':
      return 'pie'
    default:
      return 'column'
  }
}

function buildXlsxChartOptions(rows: Record<string, any>[], config: ChartConfig) {
  if (config.type === 'pie' || config.type === 'donut') {
    const data = config.countMode
      ? aggregateCount(rows, config.xAxis)
      : aggregateNumeric(rows, config.xAxis, config.yAxis || '')

    const fields = data.map((d) => d.name)
    const values = data.map((d) => d.value)

    return {
      chart: 'pie',
      titles: ['Value'],
      fields,
      data: { Value: Object.fromEntries(fields.map((f, i) => [f, values[i]])) },
    }
  }

  const { categories, series } = buildSeriesData(
    rows,
    config.xAxis,
    config.yAxis || '',
    config.seriesKey,
    config.countMode
  )

  const titles = series.map((s) => s.name)
  const data: Record<string, Record<string, number>> = {}

  series.forEach((s) => {
    data[s.name] = {}
    categories.forEach((cat, i) => {
      data[s.name][cat] = s.data[i]
    })
  })

  return {
    chart: mapChartType(config.type),
    titles,
    fields: categories,
    data,
  }
}

export async function buildReportExcel(
  definition: ReportDefinition,
  rows: Record<string, any>[],
  config?: ChartConfig
): Promise<Buffer> {
  let workbookBuffer: Buffer

  // Generate native chart workbook if config exists
  if (config) {
    const xlsxChart = new XLSXChart()
    const opts = buildXlsxChartOptions(rows, config)
    const chartBase64 = await new Promise<string>((resolve, reject) => {
      xlsxChart.generate({ ...opts, type: 'base64' }, (err: any, data: any) => {
        if (err) reject(err)
        else resolve(data)
      })
    })
    workbookBuffer = Buffer.from(chartBase64, 'base64')
  } else {
    const blank = await XlsxPopulate.fromBlankAsync()
    workbookBuffer = Buffer.from(await blank.outputAsync())
  }

  const workbook = await XlsxPopulate.fromDataAsync(workbookBuffer)

  // Ensure we have a Report sheet
  let reportSheet = workbook.sheet('Report')
  if (!reportSheet) {
    reportSheet = workbook.addSheet('Report')
  }

  const generatedAt = new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

  // Title rows
  reportSheet.cell('A1').value('FDH BANK')
  reportSheet.cell('A1').style({ bold: true, fontSize: 16 })

  reportSheet.cell('A2').value(definition.name)
  reportSheet.cell('A2').style({ bold: true, fontSize: 14 })

  reportSheet.cell('A3').value(`UAT Ref: ${definition.uatRef} | Generated: ${generatedAt}`)
  reportSheet.cell('A3').style({ fontSize: 10, italic: true })

  // Column headers
  const headerRow = 5
  definition.columns.forEach((col, i) => {
    const cell = reportSheet.cell(headerRow, i + 1)
    cell.value(col.label)
    cell.style({
      bold: true,
      fontColor: 'FFFFFF',
      fill: { type: 'solid', color: { rgb: 'f59e0b' } },
      horizontalAlignment: col.align ?? 'left',
    })
  })

  // Data rows
  rows.forEach((row, rowIndex) => {
    const currentRow = headerRow + 1 + rowIndex
    definition.columns.forEach((col, colIndex) => {
      const cell = reportSheet.cell(currentRow, colIndex + 1)
      let value = row[col.key]

      if (value == null) {
        cell.value('—')
      } else if (col.type === 'amount' && typeof value === 'number') {
        cell.value(value)
        cell.style({ numberFormat: '#,##0.00', horizontalAlignment: 'right' })
      } else if (col.type === 'date' && value instanceof Date) {
        cell.value(value)
        cell.style({ numberFormat: 'DD MMM YYYY HH:mm' })
      } else if (col.type === 'boolean') {
        cell.value(value ? 'Yes' : 'No')
      } else {
        cell.value(String(value))
      }

      // Alternating row fill
      const existingStyles = cell.style('fill')
      if (!existingStyles || !existingStyles.color) {
        cell.style({
          fill: {
            type: 'solid',
            color: { rgb: currentRow % 2 === 0 ? 'F3F4F6' : 'FFFFFF' },
          },
          horizontalAlignment: col.align ?? 'left',
        })
      }
    })
  })

  // Set column widths
  definition.columns.forEach((col, i) => {
    reportSheet.cell(headerRow, i + 1).style({ horizontalAlignment: col.align ?? 'left' })
  })

  const buffer = await workbook.outputAsync()
  return Buffer.from(buffer)
}
