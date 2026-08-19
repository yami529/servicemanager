import { describe, it, expect, vi, beforeEach } from 'vitest'

const requireAuthMock = vi.fn()

vi.mock('@/lib/auth/middleware', () => ({
  requireAuth: (req: any) => requireAuthMock(req),
}))

vi.mock('@/lib/storage/minio', () => ({
  BUCKETS: {
    TERMS_AND_CONDITIONS: 'terms-and-conditions',
    PRIVACY_POLICY: 'privacy-policy',
    PROFILE_IMAGES: 'profile-images',
    DOCUMENTS: 'documents',
    KYC_DOCUMENTS: 'kyc-documents',
    RECEIPTS: 'receipts',
    ATTACHMENTS: 'attachments',
    BACKUPS: 'backups',
    BANNERS: 'banners',
    REPORTS_EXPORTS: 'reports-exports',
    TEMPLATE_PREVIEWS: 'template-previews',
  },
  downloadFile: vi.fn(),
  getFileMetadata: vi.fn(),
}))

vi.mock('@/lib/utils/pdf-viewer', () => ({
  createPdfViewerResponse: vi.fn().mockReturnValue(
    new Response('<html>viewer</html>', {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    })
  ),
}))

import { GET } from '@/app/api/files/[bucket]/[...filename]/route'
import { downloadFile, getFileMetadata } from '@/lib/storage/minio'
import { createPdfViewerResponse } from '@/lib/utils/pdf-viewer'
import { NextRequest } from 'next/server'

function makeRequest(url: string, init?: any) {
  return new NextRequest(url, init)
}

function makeParams(bucket: string, ...filenameSegments: string[]) {
  return { params: Promise.resolve({ bucket, filename: filenameSegments }) }
}

beforeEach(() => {
  vi.clearAllMocks()
  requireAuthMock.mockResolvedValue(null)
  vi.mocked(downloadFile).mockResolvedValue(Buffer.from('fake-bytes'))
  vi.mocked(getFileMetadata).mockResolvedValue({ metaData: {} } as any)
})

describe('GET /api/files/[bucket]/[...filename]', () => {
  it('returns HTML viewer for PDF files without ?raw (public bucket, no auth)', async () => {
    const req = makeRequest('http://localhost/api/files/terms-and-conditions/doc.pdf')
    await GET(req, makeParams('terms-and-conditions', 'doc.pdf'))
    expect(requireAuthMock).not.toHaveBeenCalled()
    expect(createPdfViewerResponse).toHaveBeenCalledWith(
      'http://localhost/api/files/terms-and-conditions/doc.pdf?raw=true',
      'doc.pdf'
    )
  })

  it('returns raw PDF bytes when ?raw=true (public bucket, no auth)', async () => {
    const req = makeRequest('http://localhost/api/files/terms-and-conditions/doc.pdf?raw=true')
    const response = await GET(req, makeParams('terms-and-conditions', 'doc.pdf'))
    expect(requireAuthMock).not.toHaveBeenCalled()
    expect(createPdfViewerResponse).not.toHaveBeenCalled()
    expect(response.headers.get('Content-Type')).toBe('application/pdf')
  })

  it('returns raw image bytes for non-PDF files (public bucket, no auth)', async () => {
    const req = makeRequest('http://localhost/api/files/profile-images/photo.png')
    const response = await GET(req, makeParams('profile-images', 'photo.png'))
    expect(requireAuthMock).not.toHaveBeenCalled()
    expect(createPdfViewerResponse).not.toHaveBeenCalled()
    expect(response.headers.get('Content-Type')).toBe('image/png')
  })

  it('returns 401 for sensitive bucket without auth', async () => {
    const req = makeRequest('http://localhost/api/files/kyc-documents/passport.pdf?raw=true')
    const response = await GET(req, makeParams('kyc-documents', 'passport.pdf'))
    expect(requireAuthMock).toHaveBeenCalledOnce()
    expect(response.status).toBe(401)
    const json = await response.json()
    expect(json.error).toBe('Unauthorized')
  })

  it('serves sensitive bucket with valid admin_token cookie', async () => {
    requireAuthMock.mockResolvedValue({
      userId: 1,
      username: 'admin@example.com',
      context: 'ADMIN',
    })

    const req = makeRequest('http://localhost/api/files/kyc-documents/passport.pdf?raw=true', {
      headers: { cookie: 'admin_token=fake-admin-token' },
    })
    const response = await GET(req, makeParams('kyc-documents', 'passport.pdf'))
    expect(requireAuthMock).toHaveBeenCalledOnce()
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('application/pdf')
  })

  it('serves sensitive bucket with valid mobile Authorization bearer token', async () => {
    requireAuthMock.mockResolvedValue({
      userId: 42,
      username: 'mobile-user',
      context: 'MOBILE_BANKING',
    })

    const req = makeRequest('http://localhost/api/files/receipts/tx-123.pdf?raw=true', {
      headers: { Authorization: 'Bearer fake-mobile-token' },
    })
    const response = await GET(req, makeParams('receipts', 'tx-123.pdf'))
    expect(requireAuthMock).toHaveBeenCalledOnce()
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('application/pdf')
  })

  it('handles catch-all multi-segment filenames', async () => {
    requireAuthMock.mockResolvedValue({
      userId: 1,
      username: 'admin@example.com',
      context: 'ADMIN',
    })

    const req = makeRequest(
      'http://localhost/api/files/attachments/42/1234567890-abc123.pdf?raw=true'
    )
    const response = await GET(req, makeParams('attachments', '42', '1234567890-abc123.pdf'))
    expect(response.status).toBe(200)
    expect(downloadFile).toHaveBeenCalledWith('attachments', '42/1234567890-abc123.pdf')
  })

  it('returns 400 for an unlisted bucket', async () => {
    const req = makeRequest('http://localhost/api/files/secret-bucket/file.pdf')
    const response = await GET(req, makeParams('secret-bucket', 'file.pdf'))
    expect(response.status).toBe(400)
  })

  it('returns 404 when file does not exist in MinIO', async () => {
    vi.mocked(downloadFile).mockRejectedValue(new Error('NoSuchKey'))
    const req = makeRequest('http://localhost/api/files/terms-and-conditions/missing.pdf?raw=true')
    const response = await GET(req, makeParams('terms-and-conditions', 'missing.pdf'))
    expect(response.status).toBe(404)
  })
})
