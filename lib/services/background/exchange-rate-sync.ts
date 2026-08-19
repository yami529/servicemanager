import { ConfigurationService } from "@/lib/services/configuration-service";
import { exchangeRateService } from "@/lib/services/exchange-rate-service";
import { logsPubSub } from "@/lib/redis/logs-pubsub";

/**
 * Exchange Rate Sync Service (Mozambique)
 *
 * Pulls currency exchange rates from the IRIS reference container every
 * hour and upserts them into the exchange_rates table (the same table the
 * admin UI and mobile GraphQL read from).
 *
 * Region is determined solely by the "region" row in systemConfiguration
 * (see ConfigurationService.getRegion()) - that DB value is the only source
 * of truth per deployment. This service checks it once at start() and only
 * arms the interval when it reads "mozambique" - on Malawi the interval is
 * never scheduled at all, not merely a per-tick no-op. Malawi's rates
 * remain admin-managed.
 */

const SYNC_INTERVAL = parseInt(
  process.env.EXCHANGE_RATE_SYNC_INTERVAL || "3600000" // 1 hour
);

export class ExchangeRateSyncService {
  private syncInterval: NodeJS.Timeout | null = null;

  start(): void {
    if (this.syncInterval) {
      console.log("⚠️ Exchange rate sync service already running");
      return;
    }

    void this.armIfMozambique();
  }

  private async armIfMozambique(): Promise<void> {
    const region = await ConfigurationService.getRegion();
    if (region !== "mozambique") {
      console.log(`ℹ️ Exchange rate sync skipped - region is "${region}", not mozambique`);
      return;
    }

    console.log("🚀 Starting exchange rate sync service...");
    console.log(`   Sync interval: ${SYNC_INTERVAL / 1000 / 60} minutes`);

    this.syncInterval = setInterval(() => {
      void this.syncRates();
    }, SYNC_INTERVAL);

    // Initial sync shortly after startup
    setTimeout(() => {
      void this.syncRates();
    }, 10_000);

    console.log("✅ Exchange rate sync service started");
  }

  stop(): void {
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
      this.syncInterval = null;
    }
  }

  async syncRates(): Promise<void> {
    try {
      // Defense in depth: re-check on every tick in case the DB region
      // setting is ever changed without a worker restart.
      const region = await ConfigurationService.getRegion();
      if (region !== "mozambique") {
        return;
      }

      // Lazy-import so the IRIS client is only loaded where it's used
      const { irisReferenceService } = await import("@/lib/services/moz/reference");
      const { parseIrisExchangeRates, currencyDisplayName } = await import(
        "@/lib/services/moz/exchange-rates"
      );

      const res = await irisReferenceService.getExchangeRates();
      if (!res.ok || (res.data as any)?.header?.status !== "success") {
        throw new Error(
          `IRIS exchange rates request failed (http ok=${res.ok}, status=${(res.data as any)?.header?.status})`
        );
      }

      const parsed = parseIrisExchangeRates((res.data as any)?.body);
      if (parsed.length === 0) {
        throw new Error("IRIS exchange rates response parsed to zero currencies - format may have changed");
      }

      let updated = 0;
      for (const rate of parsed) {
        await exchangeRateService.upsertExchangeRate({
          currency: rate.currency,
          name: currencyDisplayName(rate.currency),
          buying: rate.buying,
          selling: rate.selling,
          smallNoteBuying: rate.smallNoteBuying,
          smallNoteSelling: rate.smallNoteSelling,
          isActive: true,
        });
        updated++;
      }

      console.log(
        `💱 Exchange rates synced from IRIS: ${updated} currencies (${parsed
          .map((r) => r.currency)
          .join(", ")})`
      );
      void logsPubSub.publishLog({
        service: "exchange-rate-sync",
        level: "info",
        message: `Synced ${updated} currencies from IRIS`,
        timestamp: Date.now(),
      });
    } catch (error) {
      console.error("❌ Exchange rate sync failed:", error);
      void logsPubSub.publishLog({
        service: "exchange-rate-sync",
        level: "error",
        message: `Sync failed: ${error instanceof Error ? error.message : String(error)}`,
        timestamp: Date.now(),
      });
    }
  }
}

export const exchangeRateSyncService = new ExchangeRateSyncService();
