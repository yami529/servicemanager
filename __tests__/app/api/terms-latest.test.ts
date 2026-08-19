import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/storage/minio', () => ({
  BUCKETS: { TERMS_AND_CONDITIONS: 'terms-and-conditions' },
  downloadFile: vi.fn(),
}))

import { GET } from '@/app/api/terms/latest/route'
import { downloadFile } from '@/lib/storage/minio'
import { NextRequest } from 'next/server'

beforeEach(() => vi.clearAllMocks())

describe('GET /api/terms/latest', () => {
  it('returns the published terms PDF with correct headers', async () => {
    vi.mocked(downloadFile)
      .mockResolvedValueOnce(
        Buffer.from(JSON.stringify({ publishedId: '123-terms.pdf', publishedAt: '2026-01-01' }))
      )
      .mockResolvedValueOnce(Buffer.from('pdf-binary-content'))

    const request = new NextRequest('http://localhost/api/terms/latest')
    const response = await GET(request)

    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('application/pdf')
    expect(response.headers.get('Content-Disposition')).toBe('inline; filename="123-terms.pdf"')
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600')
  })

  it('returns 404 when publishedId is null', async () => {
    vi.mocked(downloadFile).mockResolvedValue(
      Buffer.from(JSON.stringify({ publishedId: null }))
    )
    const request = new NextRequest('http://localhost/api/terms/latest')
    const response = await GET(request)
    expect(response.status).toBe(404)
  })

  it('returns 404 when manifest does not exist', async () => {
    vi.mocked(downloadFile).mockRejectedValue(new Error('NoSuchKey'))
    const request = new NextRequest('http://localhost/api/terms/latest')
    const response = await GET(request)
    expect(response.status).toBe(404)
  })

  it('handles publishedId with spaces in filename', async () => {
    vi.mocked(downloadFile)
      .mockResolvedValueOnce(
        Buffer.from(JSON.stringify({ publishedId: '123-FDH Terms and Conditions.pdf' }))
      )
      .mockResolvedValueOnce(Buffer.from('pdf-binary-content'))

    const request = new NextRequest('http://localhost/api/terms/latest')
    const response = await GET(request)

    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Disposition')).toBe('inline; filename="123-FDH Terms and Conditions.pdf"')
  })
})
