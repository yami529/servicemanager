/**
 * T24 Account Balance API Integration
 * 
 * Fetches account balances from T24 Core Banking System via ESB
 * Includes Redis caching to reduce T24 API calls.
 * 
 * Endpoint: GET {ESB_BASE_URL}/api/esb/accounts/account/v1/balances/{account_number}
 * See lib/config/esb-config.ts for URL configuration
 * Auth: Basic Auth (username:password)
 * 
 * Cache TTL: Configurable via T24_BALANCE_CACHE_TTL env var (default: 30 seconds)
 */

import { redis } from "@/lib/db/redis";
import { prisma } from "@/lib/db/prisma";
import { getActiveServiceUrls, getActiveCoreClient } from "@/lib/config/service-urls";

// Cache configuration
const BALANCE_CACHE_TTL = parseInt(process.env.T24_BALANCE_CACHE_TTL || "30"); // seconds
const CACHE_KEY_PREFIX = "t24:balance:";

/** Strip thousands separators and keep only a clean decimal string. */
function normalizeDecimal(value: string | number | undefined): string {
  if (value === undefined || value === null) return "0";
  const cleaned = String(value).replace(/,/g, "").trim();
  if (cleaned === "" || isNaN(Number(cleaned))) return "0";
  return cleaned;
}

interface T24BalanceResponse {
  working_balance: string;
  available_balance: string;
  cleared_balance: string;
  online_actual_balance: string;
  currency_id: string;
}

interface T24APIResponse {
  header: {
    audit: {
      T24_time: number;
      responseParse_time: number;
      requestParse_time: number;
    };
    page_start: number;
    page_token: string;
    total_size: number;
    page_size: number;
    status: string;
  };
  body: Array<{
    workingBalance: string;
    availableBalance: string;
    clearedBalance: string;
    onlineActualBalance: string;
    currencyId: string;
    accountId?: string;
  }>;
}

export class T24BalanceService {
  /**
   * Fetch account balance from T24/IRIS with Redis caching
   */
  async getAccountBalance(
    accountNumber: string
  ): Promise<T24BalanceResponse | null> {
    const cacheKey = `${CACHE_KEY_PREFIX}${accountNumber}`;

    try {
      // Check cache first
      const cached = await redis.get(cacheKey);
      if (cached) {
        console.log(`✅ Cache hit for account balance: ${accountNumber}`);
        return JSON.parse(cached) as T24BalanceResponse;
      }

      console.log(`🔄 Cache miss - fetching balance from T24 for account: ${accountNumber}`);

      const [client, urls] = await Promise.all([getActiveCoreClient(), getActiveServiceUrls()]);
      const result = await client.get<T24APIResponse>(urls.accountBalance(accountNumber));

      if (!result.ok || !result.data) {
        console.error(
          `❌ T24 API error: ${result.status} ${result.statusText}`,
          result.error
        );
        return null;
      }

      const data = result.data;

      if (data.header?.status !== "success") {
        console.error(`❌ T24 API returned non-success status: ${data.header?.status}`);
        return null;
      }

      // Validate the response belongs to the requested account
      if (data.body?.[0]?.accountId && data.body[0].accountId !== accountNumber) {
        console.error(`❌ T24 account mismatch: requested ${accountNumber}, got ${data.body[0].accountId}`);
        return null;
      }

      const audit = data.header.audit;
      if (audit?.T24_time > 2000) {
        console.warn(`⚠️ Slow T24 balance query: ${accountNumber} took ${audit.T24_time}ms`);
      }

      const balance = this.flattenBalanceResponse(data);

      // Cache successful response and write back to DB
      if (balance) {
        await redis.set(cacheKey, JSON.stringify(balance), "EX", BALANCE_CACHE_TTL);
        console.log(`💾 Cached balance for ${accountNumber} (TTL: ${BALANCE_CACHE_TTL}s)`);

        // Write-back to DB so MobileUserAccount always reflects the latest T24 balance
        await prisma.mobileUserAccount.updateMany({
          where: { accountNumber },
          data: {
            balance: balance.available_balance || "0",
            workingBalance: balance.working_balance,
            availableBalance: balance.available_balance,
            clearedBalance: balance.cleared_balance,
            updatedAt: new Date(),
          },
        });
      }

      return balance;
    } catch (error) {
      console.error(`❌ T24 balance fetch failed for ${accountNumber}:`, error);
      return null;
    }
  }

  /**
   * Invalidate cached balance for an account
   * Call this after transactions that affect the balance
   */
  async invalidateBalanceCache(accountNumber: string): Promise<void> {
    const cacheKey = `${CACHE_KEY_PREFIX}${accountNumber}`;
    await redis.del(cacheKey);
    console.log(`🗑️ Invalidated balance cache for ${accountNumber}`);
  }

  /**
   * Flatten nested T24 response to simple object
   */
  private flattenBalanceResponse(
    response: T24APIResponse
  ): T24BalanceResponse | null {
    if (!response.body || response.body.length === 0) {
      console.error("❌ Empty T24 response body");
      return null;
    }

    const balanceInfo = response.body[0];

    return {
      working_balance: normalizeDecimal(balanceInfo.workingBalance),
      available_balance: normalizeDecimal(balanceInfo.availableBalance),
      cleared_balance: normalizeDecimal(balanceInfo.clearedBalance),
      online_actual_balance: normalizeDecimal(balanceInfo.onlineActualBalance),
      currency_id: balanceInfo.currencyId || "",
    };
  }

  /**
   * Get all balance types (working, available, cleared, online)
   * Returns tuple similar to Elixir implementation
   */
  async getAccountBalanceExtended(
    accountNumber: string
  ): Promise<{
    ok: boolean;
    workingBalance?: string;
    availableBalance?: string;
    clearedBalance?: string;
    onlineActualBalance?: string;
    currency_id?: string;
    error?: string;
  }> {
    const balance = await this.getAccountBalance(accountNumber);

    if (!balance) {
      return { ok: false, error: "Failed to fetch balance from T24" };
    }

    if (!balance.working_balance) {
      return { ok: false, error: "Missing working balance in T24 response" };
    }

    return {
      ok: true,
      workingBalance: balance.working_balance,
      availableBalance: balance.available_balance,
      clearedBalance: balance.cleared_balance,
      onlineActualBalance: balance.online_actual_balance,
      currency_id: balance.currency_id,
    };
  }

  /**
   * Test connection to T24 API
   */
  async testConnection(): Promise<boolean> {
    try {
      // Use a test account number
      const testAccount = process.env.T24_TEST_ACCOUNT || "1520000114607";
      const balance = await this.getAccountBalance(testAccount);
      return balance !== null;
    } catch (error) {
      console.error("❌ T24 connection test failed:", error);
      return false;
    }
  }
}

// Singleton instance
export const t24BalanceService = new T24BalanceService();
