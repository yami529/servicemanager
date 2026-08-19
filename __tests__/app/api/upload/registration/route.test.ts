import { describe, it, expect, vi, beforeEach } from 'vitest'

const uploadFileMock = vi.fn()

vi.mock('@/lib/storage/minio', () => ({
  BUCKETS: {
    ATTACHMENTS: 'attachments',
    PROFILE_IMAGES: 'profile-images',
  },
  uploadFile: (bucket: string, fileName: string, buffer: Buffer, metadata?: any) =>
    uploadFileMock(bucket, fileName, buffer, metadata),
}))

vi.mock('@/lib/utils/rate-limit', () => ({
  getClientIdentifier: () => 'test-client',
  checkRateLimit: () => Promise.resolve({ success: true, limit: 10, remaining: 9, resetAt: Date.now() + 60000 }),
}))

import { POST } from '@/app/api/upload/registration/route'
import { BUCKETS } from '@/lib/storage/minio'
import { NextRequest } from 'next/server'

function makeFileContent(size: number = 1024): ArrayBuffer {
  return new Uint8Array(size).fill(0).buffer as ArrayBuffer
}

function makeUploadRequest(fields: {
  file?: { name: string; type: string; content: ArrayBuffer }
  bucket?: string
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

  return {
    formData: async () => formData,
  } as unknown as NextRequest
}

beforeEach(() => {
  vi.clearAllMocks()
  uploadFileMock.mockResolvedValue({
    url: '/api/files/attachments/registration/1234567890-abc123.jpg',
    etag: 'fake-etag',
  })
})

describe('POST /api/upload/registration', () => {
  it('uploads an image without authentication', async () => {
    const response = await POST(makeUploadRequest({
      file: { name: 'id.jpg', type: 'image/jpeg', content: makeFileContent() },
      bucket: BUCKETS.ATTACHMENTS,
    }))

    expect(response.status).toBe(200)
    const json = await response.json()
    expect(json.success).toBe(true)
    expect(uploadFileMock).toHaveBeenCalledOnce()
    expect(uploadFileMock).toHaveBeenCalledWith(
      BUCKETS.ATTACHMENTS,
      expect.stringMatching(/^registration\/\d+-[a-f0-9]+\.jpg$/),
      expect.any(Buffer),
      expect.objectContaining({
        'Content-Type': 'image/jpeg',
        'X-Upload-Category': 'image',
        'X-Original-Filename': 'id.jpg',
      })
    )
  })

  it('rejects a non-image file type', async () => {
    const response = await POST(makeUploadRequest({
      file: { name: 'id.pdf', type: 'application/pdf', content: makeFileContent() },
      bucket: BUCKETS.ATTACHMENTS,
    }))

    expect(response.status).toBe(400)
    expect(uploadFileMock).not.toHaveBeenCalled()
    const json = await response.json()
    expect(json.error).toBe('File type application/pdf not allowed')
  })

  it('rejects uploads to buckets other than attachments', async () => {
    const response = await POST(makeUploadRequest({
      file: { name: 'id.jpg', type: 'image/jpeg', content: makeFileContent() },
      bucket: BUCKETS.PROFILE_IMAGES,
    }))

    expect(response.status).toBe(400)
    expect(uploadFileMock).not.toHaveBeenCalled()
    const json = await response.json()
    expect(json.error).toBe('Invalid bucket for registration upload: profile-images')
  })

  it('returns 400 when no file is provided', async () => {
    const response = await POST(makeUploadRequest({}))

    expect(response.status).toBe(400)
    expect(uploadFileMock).not.toHaveBeenCalled()
  })
})
