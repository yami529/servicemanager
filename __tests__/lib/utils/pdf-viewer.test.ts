import { describe, it, expect } from 'vitest'
import { createPdfViewerResponse } from '@/lib/utils/pdf-viewer'

describe('createPdfViewerResponse', () => {
  it('returns text/html content type', async () => {
    const response = createPdfViewerResponse('/api/files/terms/file.pdf?raw=true', 'file.pdf')
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8')
  })

  it('embeds the raw PDF url in the rendered HTML', async () => {
    const rawUrl = '/api/files/terms-and-conditions/123-terms.pdf?raw=true'
    const response = createPdfViewerResponse(rawUrl, '123-terms.pdf')
    const html = await response.text()
    expect(html).toContain(rawUrl)
  })

  it('loads pdf.js from /pdfjs/pdf.min.mjs', async () => {
    const response = createPdfViewerResponse('/api/files/terms/file.pdf?raw=true', 'file.pdf')
    const html = await response.text()
    expect(html).toContain('/pdfjs/pdf.min.mjs')
  })

  it('sets workerSrc to /pdfjs/pdf.worker.min.mjs', async () => {
    const response = createPdfViewerResponse('/api/files/terms/file.pdf?raw=true', 'file.pdf')
    const html = await response.text()
    expect(html).toContain('/pdfjs/pdf.worker.min.mjs')
  })

  it('sets Cache-Control to no-store', async () => {
    const response = createPdfViewerResponse('/api/files/terms/file.pdf?raw=true', 'file.pdf')
    expect(response.headers.get('Cache-Control')).toBe('no-store')
  })

  it('escapes single quotes in filename to prevent XSS', async () => {
    const response = createPdfViewerResponse('/safe-url', `it's a file.pdf`)
    const html = await response.text()
    expect(html).not.toContain(`it's a file`)
  })

  it('escapes angle brackets in filename to prevent title-tag injection', async () => {
    const response = createPdfViewerResponse('/safe-url', '</title><script>alert(1)</script><title>')
    const html = await response.text()
    expect(html).not.toContain('</title><script>')
    expect(html).toContain('&lt;/title&gt;')
  })

  it('escapes ampersands in filename before other entities', async () => {
    const response = createPdfViewerResponse('/safe-url', 'A&B.pdf')
    const html = await response.text()
    expect(html).toContain('A&amp;B.pdf')
    expect(html).not.toContain('A&B.pdf')
  })
})
