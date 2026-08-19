// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { notificationEvents } from '@/lib/events/notification-events';
import { redisClient } from '@/lib/redis/client';

async function waitFor(
  predicate: () => boolean,
  timeoutMs = 2000,
  intervalMs = 50
): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return true;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  return false;
}

describe('notificationEvents Redis pub/sub', () => {
  beforeAll(async () => {
    await redisClient.initialize();
  });

  afterAll(async () => {
    await redisClient.close();
  });

  it('delivers a published notification to the matching subscriber', async () => {
    const received: any[] = [];
    const testNotification = {
      id: 'notif-1',
      title: 'Test Notification',
      body: 'Hello from Redis',
    };

    const unsubscribe = await notificationEvents.subscribe(1, (payload) => {
      received.push(payload.notification);
    });

    try {
      await notificationEvents.publish(1, testNotification);
      const ok = await waitFor(() => received.length > 0);
      expect(ok).toBe(true);
      expect(received[0]).toEqual(testNotification);
    } finally {
      unsubscribe();
    }
  });

  it('does not deliver notifications intended for other users', async () => {
    const received: any[] = [];
    const otherNotification = {
      id: 'notif-2',
      title: 'Other Notification',
      body: 'This should not be received',
    };

    const unsubscribe = await notificationEvents.subscribe(1, (payload) => {
      received.push(payload.notification);
    });

    try {
      await notificationEvents.publish(2, otherNotification);
      // Wait briefly to ensure no cross-user delivery.
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(received).toHaveLength(0);
    } finally {
      unsubscribe();
    }
  });
});
