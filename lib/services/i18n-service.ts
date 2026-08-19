import { prisma } from "@/lib/db/prisma";
import { redisClient } from "@/lib/redis/client";
import { ServiceChannel, servicePubSub } from "@/lib/redis/pubsub";

export type TranslationMap = Record<string, string>;

export class I18nService {
  private static readonly REDIS_PREFIX = "i18n:overrides:";

  /**
   * Get all translation overrides for a specific locale.
   * Uses Redis for sub-millisecond lookups with DB fallback.
   */
  async getOverrides(locale: string): Promise<TranslationMap> {
    const redisKey = `${I18nService.REDIS_PREFIX}${locale}`;

    try {
      if (redisClient.isConnected()) {
        const cached = await redisClient.getPublisher().get(redisKey);
        if (cached) {
          return JSON.parse(cached);
        }
      }

      // DB Fallback
      const overrides = await prisma.translationOverride.findMany({
        where: { locale },
      });

      const map: TranslationMap = {};
      for (const o of overrides) {
        map[o.key] = o.value;
      }

      // Cache in Redis for next time
      if (redisClient.isConnected()) {
        await redisClient.getPublisher().set(
          redisKey,
          JSON.stringify(map),
          "EX",
          86400 // Cache for 24 hours
        );
      }

      return map;
    } catch (error) {
      console.error(`[I18nService] Failed to get overrides for ${locale}:`, error);
      return {};
    }
  }

  /**
   * Update or create a translation override.
   * Updates PostgreSQL, busts/updates Redis cache, and broadcasts to clients.
   */
  async updateOverride(key: string, locale: string, value: string): Promise<void> {
    try {
      // 1. Update PostgreSQL
      await prisma.translationOverride.upsert({
        where: { key_locale: { key, locale } },
        update: { value },
        create: { key, locale, value },
      });

      // 2. Update Redis Cache (Force refresh from DB)
      const redisKey = `${I18nService.REDIS_PREFIX}${locale}`;
      if (redisClient.isConnected()) {
        // We fetch all from DB and set back to Redis to ensure consistency
        const all = await prisma.translationOverride.findMany({
          where: { locale },
        });
        const map: TranslationMap = {};
        for (const o of all) {
          map[o.key] = o.value;
        }
        await redisClient.getPublisher().set(redisKey, JSON.stringify(map), "EX", 86400);
      }

      // 3. Broadcast to all instances via Redis Pub/Sub
      await servicePubSub.publishStatus(ServiceChannel.I18N_UPDATES, {
        service: "i18n",
        timestamp: Date.now(),
        status: { key, locale, value },
      });

      console.log(`[I18nService] Updated ${key} [${locale}] to "${value}"`);
    } catch (error) {
      console.error(`[I18nService] Failed to update override:`, error);
      throw error;
    }
  }

  /**
   * Reset a translation override back to the default (hardcoded) value.
   */
  async resetOverride(key: string, locale: string): Promise<void> {
    try {
      // 1. Delete from PostgreSQL
      await prisma.translationOverride.delete({
        where: { key_locale: { key, locale } },
      });

      // 2. Update Redis Cache
      const redisKey = `${I18nService.REDIS_PREFIX}${locale}`;
      if (redisClient.isConnected()) {
        const all = await prisma.translationOverride.findMany({
          where: { locale },
        });
        const map: TranslationMap = {};
        for (const o of all) {
          map[o.key] = o.value;
        }
        await redisClient.getPublisher().set(redisKey, JSON.stringify(map), "EX", 86400);
      }

      // 3. Broadcast Reset (null value signals to clients to use default)
      await servicePubSub.publishStatus(ServiceChannel.I18N_UPDATES, {
        service: "i18n",
        timestamp: Date.now(),
        status: { key, locale, value: null },
      });

      console.log(`[I18nService] Reset ${key} [${locale}] to default`);
    } catch (error) {
      // If it doesn't exist in DB, just ignore
      console.warn(`[I18nService] Could not reset ${key} [${locale}]: may not exist`);
    }
  }
}

export const i18nService = new I18nService();
