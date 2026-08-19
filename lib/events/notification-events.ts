import { redisClient } from '@/lib/redis/client';
import type Redis from 'ioredis';

export interface NotificationPublishedPayload {
  userId: number;
  notification: any;
}

class NotificationEventBus {
  private subscriber: Redis;
  private handlers = new Map<string, Set<(payload: NotificationPublishedPayload) => void>>();
  private ready: Promise<void>;

  constructor() {
    this.subscriber = redisClient.getSubscriber();
    this.ready = redisClient.initialize().then(() => {
      this.subscriber.on('message', (channel, message) => {
        const handlers = this.handlers.get(channel);
        if (!handlers) return;
        try {
          const payload = JSON.parse(message) as NotificationPublishedPayload;
          handlers.forEach((handler) => handler(payload));
        } catch (e) {
          console.error('Failed to parse notification payload:', e);
        }
      });
    });
  }

  private channelFor(userId: number): string {
    return `notifications:${userId}`;
  }

  async subscribe(
    userId: number,
    handler: (payload: NotificationPublishedPayload) => void
  ): Promise<() => void> {
    await this.ready;
    const channel = this.channelFor(userId);
    if (!this.handlers.has(channel)) {
      this.handlers.set(channel, new Set());
      this.subscriber.subscribe(channel).catch((err) =>
        console.error(`Failed to subscribe to ${channel}:`, err)
      );
    }
    const set = this.handlers.get(channel)!;
    set.add(handler);

    return () => {
      set.delete(handler);
      if (set.size === 0) {
        this.handlers.delete(channel);
        this.subscriber.unsubscribe(channel).catch((err) =>
          console.error(`Failed to unsubscribe from ${channel}:`, err)
        );
      }
    };
  }

  async publish(userId: number, notification: any): Promise<void> {
    await this.ready;
    const channel = this.channelFor(userId);
    const payload: NotificationPublishedPayload = { userId, notification };
    await redisClient.getPublisher().publish(channel, JSON.stringify(payload));
  }
}

export const notificationEvents = new NotificationEventBus();
