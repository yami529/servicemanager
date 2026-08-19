import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db/prisma', () => ({
  prisma: {
    mobileUser: { findUnique: vi.fn() },
    mobileDevice: { findMany: vi.fn(), updateMany: vi.fn() },
    pushNotification: { create: vi.fn(), update: vi.fn() },
    notificationChannelConfig: { findUnique: vi.fn() },
  },
}))

vi.mock('@/lib/firebase/admin', () => ({
  messaging: {
    sendEachForMulticast: vi.fn().mockResolvedValue({
      successCount: 1,
      failureCount: 0,
      responses: [{ success: true }],
    }),
  },
}))

vi.mock('@/lib/services/notifications/channel-config', () => ({
  getNotificationChannelConfig: vi.fn(),
}))

import { PushNotificationService } from '@/lib/services/push-notification'
import { prisma } from '@/lib/db/prisma'
import { messaging } from '@/lib/firebase/admin'
import { getNotificationChannelConfig } from '@/lib/services/notifications/channel-config'
import { NotificationType } from '@prisma/client'

const activeUser = { pushNotifications: true, isBlocked: false, isActive: true }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.mobileUser.findUnique).mockResolvedValue(activeUser as any)
  vi.mocked(prisma.pushNotification.create).mockResolvedValue({ id: 'notif-1' } as any)
  vi.mocked(prisma.pushNotification.update).mockResolvedValue({} as any)
  vi.mocked(getNotificationChannelConfig).mockResolvedValue({
    pushEnabled: true,
    smsEnabled: true,
    emailEnabled: true,
  })
})

describe('send() with noFallback', () => {
  it('returns null and makes exactly one device query when primaryOnly=true, noFallback=true, no primary found', async () => {
    vi.mocked(prisma.mobileDevice.findMany).mockResolvedValueOnce([])

    const result = await PushNotificationService.send({
      userId: 1,
      type: 'NEW_DEVICE_ATTEMPT',
      title: 'New Device',
      body: 'Needs approval',
      primaryOnly: true,
      noFallback: true,
    })

    expect(result).toBeNull()
    expect(vi.mocked(prisma.mobileDevice.findMany)).toHaveBeenCalledTimes(1)
  })

  it('falls back to any active device when primaryOnly=true, noFallback=false (or omitted), no primary found', async () => {
    const fallbackDevice = { id: 2, deviceId: 'dev-2', fcmToken: 'token-2' }
    vi.mocked(prisma.mobileDevice.findMany)
      .mockResolvedValueOnce([])             // primary lookup → empty
      .mockResolvedValueOnce([fallbackDevice] as any) // fallback lookup → has device

    const result = await PushNotificationService.send({
      userId: 1,
      type: 'TRANSACTION_COMPLETE',
      title: 'Transaction',
      body: 'Done',
      primaryOnly: true,
      // noFallback omitted → defaults to undefined / falsy
    })

    expect(result).not.toBeNull()
    expect(vi.mocked(prisma.mobileDevice.findMany)).toHaveBeenCalledTimes(2)
  })

  it('persists the notification but skips FCM when push is admin-disabled for the type', async () => {
    vi.mocked(getNotificationChannelConfig).mockResolvedValue({
      pushEnabled: false,
      smsEnabled: true,
      emailEnabled: true,
    })
    vi.mocked(prisma.mobileDevice.findMany).mockResolvedValue([{ fcmToken: 'tok' }] as any)

    await PushNotificationService.send({
      userId: 1,
      type: NotificationType.PROMOTION,
      title: ' Promo',
      body: 'Body',
    })

    expect(prisma.pushNotification.create).toHaveBeenCalledTimes(1)
    expect(prisma.pushNotification.update).toHaveBeenCalledTimes(1)
    // FCM must not be invoked
    expect(messaging!.sendEachForMulticast).not.toHaveBeenCalled()
  })
})
