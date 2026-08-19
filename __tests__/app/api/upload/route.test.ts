import { describe, it, expect, vi, beforeEach } from 'vitest'

const uploadFileMock = vi.fn()
const requireAuthMock = vi.fn()

vi.mock('@/lib/auth/middleware', () => ({
  requireAuth: (req: any) => requireAuthMock(req),
}))

vi.mock('@/lib/storage/minio', () => ({
  BUCKETS: {
    PROFILE_IMAGES: 'profile-images',
    DOCUMENTS: 'documents',
    KYC_DOCUMENTS: 'kyc-documents',
    RECEIPTS: 'receipts',
    ATTACHMENTS: 'attachments',
    BACKUPS: 'backups',
    TERMS_AND_CONDITIONS: 'terms-and-conditions',
    PRIVACY_POLICY: 'privacy-policy',
    BANNERS: 'banners',
    REPORTS_EXPORTS: 'reports-exports',
    TEMPLATE_PREVIEWS: 'template-previews',
  },
  uploadFile: (bucket: string, fileName: string, buffer: Buffer, metadata?: any) =>
    uploadFileMock(bucket, fileName, buffer, metadata),
}))

import { POST } from '@/app/api/upload/route'
import { BUCKETS } from '@/lib/storage/minio'
import { NextRequest } from 'next/server'

function makeFileContent(size: number = 1024): ArrayBuffer {
  return new Uint8Array(size).fill(0).buffer as ArrayBuffer
}

function makeUploadRequest(fields: {
  file?: { name: string; type: string; content: ArrayBuffer }
  bucket?: string
  category?: string
  userId?: string
}) {
  const formData = new FormData()
  if (fields.file) {
    formData.append(
      'file',
      new File([fields.file.content], fields.file.name, { type: fields.file.type })
    )
  }
  if (fields.bucket !== undefined) {
    formData.append('bucket', fields.bucket)
  }
  if (fields.category !== undefined) {
    formData.append('category', fields.category)
  }
  if (fields.userId !== undefined) {
    formData.append('userId', fields.userId)
  }

  return {
    formData: async () => formData,
  } as unknown as NextRequest
}

beforeEach(() => {
  vi.clearAllMocks()
  requireAuthMock.mockResolvedValue({
    userId: 42,
    username: 'mobile-user',
    context: 'MOBILE_BANKING',
  })
  uploadFileMock.mockResolvedValue({
    url: '/api/files/profile-images/42/1234567890-abc123.jpg',
    etag: 'fake-etag',
  })
})

describe('POST /api/upload', () => {
  it('returns 401 when the request is not authenticated', async () => {
    requireAuthMock.mockResolvedValue(null)

    const response = await POST(makeUploadRequest({
      file: { name: 'avatar.jpg', type: 'image/jpeg', content: makeFileContent() },
      bucket: BUCKETS.PROFILE_IMAGES,
      category: 'image',
    }))

    expect(response.status).toBe(401)
    expect(uploadFileMock).not.toHaveBeenCalled()

    const json = await response.json()
    expect(json.error).toBe('Unauthorized')
  })

  it('returns 403 when a mobile user tries to upload into another users prefix', async () => {
    const response = await POST(makeUploadRequest({
      file: { name: 'avatar.jpg', type: 'image/jpeg', content: makeFileContent() },
      bucket: BUCKETS.PROFILE_IMAGES,
      category: 'image',
      userId: '99',
    }))

    expect(response.status).toBe(403)
    expect(uploadFileMock).not.toHaveBeenCalled()

    const json = await response.json()
    expect(json.error).toBe('Forbidden')
  })

  it('succeeds with a recognized bucket', async () => {
    const response = await POST(makeUploadRequest({
      file: { name: 'avatar.jpg', type: 'image/jpeg', content: makeFileContent() },
      bucket: BUCKETS.PROFILE_IMAGES,
      category: 'image',
      userId: '42',
    }))
    expect(response.status).toBe(200)

    const json = await response.json()
    expect(json.success).toBe(true)
    expect(json.data.bucket).toBe(BUCKETS.PROFILE_IMAGES)
    expect(uploadFileMock).toHaveBeenCalledOnce()
    expect(uploadFileMock).toHaveBeenCalledWith(
      BUCKETS.PROFILE_IMAGES,
      expect.stringMatching(/^42\/\d+-[a-f0-9]+\.jpg$/),
      expect.any(Buffer),
      expect.objectContaining({
        'Content-Type': 'image/jpeg',
        'X-Upload-Category': 'image',
        'X-Original-Filename': 'avatar.jpg',
      })
    )
  })

  it('returns 400 with a clear message for an unknown bucket', async () => {
    const response = await POST(makeUploadRequest({
      file: { name: 'avatar.jpg', type: 'image/jpeg', content: makeFileContent() },
      bucket: 'avatars',
      category: 'image',
      userId: '42',
    }))
    expect(response.status).toBe(400)
    expect(uploadFileMock).not.toHaveBeenCalled()

    const json = await response.json()
    expect(json.error).toBe('Invalid bucket: avatars')
  })

  it('falls back to the default ATTACHMENTS bucket when no bucket is provided', async () => {
    const response = await POST(makeUploadRequest({
      file: { name: 'doc.pdf', type: 'application/pdf', content: makeFileContent() },
      category: 'document',
    }))
    expect(response.status).toBe(200)

    const json = await response.json()
    expect(json.success).toBe(true)
    expect(json.data.bucket).toBe(BUCKETS.ATTACHMENTS)
    expect(uploadFileMock).toHaveBeenCalledOnce()
    expect(uploadFileMock).toHaveBeenCalledWith(
      BUCKETS.ATTACHMENTS,
      expect.stringMatching(/^42\/\d+-[a-f0-9]+\.pdf$/),
      expect.any(Buffer),
      expect.any(Object)
    )
  })

  it('allows admin-web users to upload on behalf of another user', async () => {
    requireAuthMock.mockResolvedValue({
      userId: 1,
      username: 'admin@example.com',
      context: 'ADMIN_WEB',
    })

    const response = await POST(makeUploadRequest({
      file: { name: 'avatar.jpg', type: 'image/jpeg', content: makeFileContent() },
      bucket: BUCKETS.PROFILE_IMAGES,
      category: 'image',
      userId: '99',
    }))

    expect(response.status).toBe(200)

    const json = await response.json()
    expect(json.success).toBe(true)
    expect(uploadFileMock).toHaveBeenCalledOnce()
    expect(uploadFileMock).toHaveBeenCalledWith(
      BUCKETS.PROFILE_IMAGES,
      expect.stringMatching(/^99\/\d+-[a-f0-9]+\.jpg$/),
      expect.any(Buffer),
      expect.any(Object)
    )
  })

  it('accepts image/heic under category=image', async () => {
    const response = await POST(makeUploadRequest({
      file: { name: 'avatar.heic', type: 'image/heic', content: makeFileContent() },
      bucket: BUCKETS.PROFILE_IMAGES,
      category: 'image',
      userId: '42',
    }))
    expect(response.status).toBe(200)

    const json = await response.json()
    expect(json.success).toBe(true)
    expect(uploadFileMock).toHaveBeenCalledOnce()
    expect(uploadFileMock).toHaveBeenCalledWith(
      BUCKETS.PROFILE_IMAGES,
      expect.stringMatching(/^42\/\d+-[a-f0-9]+\.heic$/),
      expect.any(Buffer),
      expect.objectContaining({
        'Content-Type': 'image/heic',
        'X-Upload-Category': 'image',
        'X-Original-Filename': 'avatar.heic',
      })
    )
  })

  it('accepts image/heif under category=image', async () => {
    const response = await POST(makeUploadRequest({
      file: { name: 'avatar.heif', type: 'image/heif', content: makeFileContent() },
      bucket: BUCKETS.PROFILE_IMAGES,
      category: 'image',
      userId: '42',
    }))
    expect(response.status).toBe(200)

    const json = await response.json()
    expect(json.success).toBe(true)
    expect(uploadFileMock).toHaveBeenCalledOnce()
    expect(uploadFileMock).toHaveBeenCalledWith(
      BUCKETS.PROFILE_IMAGES,
      expect.stringMatching(/^42\/\d+-[a-f0-9]+\.heif$/),
      expect.any(Buffer),
      expect.objectContaining({
        'Content-Type': 'image/heif',
        'X-Upload-Category': 'image',
        'X-Original-Filename': 'avatar.heif',
      })
    )
  })

  it('rejects unsupported image types under category=image', async () => {
    const response = await POST(makeUploadRequest({
      file: { name: 'avatar.tiff', type: 'image/tiff', content: makeFileContent() },
      bucket: BUCKETS.PROFILE_IMAGES,
      category: 'image',
      userId: '42',
    }))
    expect(response.status).toBe(400)
    expect(uploadFileMock).not.toHaveBeenCalled()

    const json = await response.json()
    expect(json.error).toBe('File type image/tiff not allowed for category image')
  })
})
