/**
 * T24 Account Details API Integration
 * 
 * Fetches detailed account information including holder details, category, status, and customer info
 * 
 * Endpoint: GET {ESB_BASE_URL}/api/esb/accounts/1.0/account/{account_number}
 * See lib/config/esb-config.ts for URL configuration
 * Auth: Basic Auth (username:password)
 */

import { redis } from "@/lib/db/redis";
import { prisma } from "@/lib/db/prisma";
import { getActiveServiceUrls, getActiveCoreClient } from "@/lib/config/service-urls";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { getRegionCurrency } from "@/lib/config/region-config";
import { normalizePhoneNumber } from "@/lib/utils/phone";

// Cache configuration
const ACCOUNT_DETAILS_CACHE_TTL = parseInt(process.env.T24_ACCOUNT_DETAILS_CACHE_TTL || "300"); // 5 minutes
const CACHE_KEY_PREFIX = "t24:account-details:";

interface T24AccountDetail {
  arrangementID?: string[];
  accountID?: string[];
  accountCurrency?: string[];
}

interface T24CustomerDetail {
  firstName?: string[];
  lastName?: string[];
  customerType?: string[];
  phoneNumber?: string[];
  street?: string[];
  dateOfBirth?: string[];
  postCode?: string[];
  employmentStatus?: string[];
  townCountry?: string[];
  email?: string[];
  maritalStatus?: string[];
  customer?: string[];
}

interface T24AccountInfo {
  holderName?: string;
  positionType?: string;
  nickName?: string;
  categoryName?: string;
  accountStatus?: string;
  onlineLimit?: string;
  accountDetails?: T24AccountDetail[];
  dateTo?: string;
  CUSTOMER?: number;
  "ACCOUNT.DETAILS"?: Array<{ accountStatus?: string[] }>;
  customerDetails?: T24CustomerDetail[];
  openingDate?: string;
  categoryId?: string;
  HVT?: string;
  dateFrom?: string;
}

interface T24AccountDetailsResponse {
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
  body: T24AccountInfo[];
}

export class T24AccountDetailsService {
  /**
   * Get detailed account information from T24 with Redis caching
   */
  async getAccountDetails(
    accountNumber: string
  ): Promise<T24AccountDetailsResponse | null> {
    const cacheKey = `${CACHE_KEY_PREFIX}${accountNumber}`;

    try {
      // Check cache first
      const cached = await redis.get(cacheKey);
      if (cached) {
        console.log(`✅ Cache hit for account details: ${accountNumber}`);
        return JSON.parse(cached) as T24AccountDetailsResponse;
      }

      console.log(`🔄 Cache miss - fetching account details from T24 for: ${accountNumber}`);

      const [client, urls] = await Promise.all([getActiveCoreClient(), getActiveServiceUrls()]);
      const result = await client.get<T24AccountDetailsResponse>(urls.accountDetails(accountNumber));

      if (!result.ok || !result.data) {
        console.error(
          `❌ T24 API error: ${result.status} ${result.statusText}`,
          result.error
        );
        return null;
      }

      const data = result.data;

      if (!data.body || !Array.isArray(data.body)) {
        console.error("❌ Invalid T24 response: no body array");
        return null;
      }

      // Cache successful response
      await redis.set(cacheKey, JSON.stringify(data), "EX", ACCOUNT_DETAILS_CACHE_TTL);
      console.log(`💾 Cached account details for ${accountNumber} (TTL: ${ACCOUNT_DETAILS_CACHE_TTL}s)`);

      return data;
    } catch (error) {
      console.error(`❌ T24 account details fetch failed for ${accountNumber}:`, error);
      return null;
    }
  }

  /**
   * Invalidate cached account details
   * Call this if account details change unexpectedly
   */
  async invalidateCache(accountNumber: string): Promise<void> {
    const cacheKey = `${CACHE_KEY_PREFIX}${accountNumber}`;
    await redis.del(cacheKey);
    console.log(`🗑️ Invalidated account details cache for ${accountNumber}`);
  }

  /**
   * Get formatted account details
   * Returns a simplified object with commonly used fields
   * Checks local database first, then T24 cache, then T24 API
   */
  async getAccountDetailsFormatted(accountNumber: string): Promise<{
    ok: boolean;
    data?: {
      accountNumber: string;
      holderName: string;
      categoryId: string;
      categoryName: string;
      accountStatus: string;
      currency: string;
      openingDate: string;
      nickName?: string;
      onlineLimit?: string;
      positionType?: string;
      hvt?: string;
      dateFrom?: string;
      dateTo?: string;
      customer?: {
        id: number;
        firstName: string;
        lastName: string;
        phoneNumber: string;
        email: string;
        dateOfBirth: string;
        street: string;
        town: string;
        maritalStatus: string;
        employmentStatus: string;
        customerType?: string;
      };
    };
    error?: string;
  }> {
    const region = await ConfigurationService.getRegion();

    // 1. Check local database first (fastest, permanent cache for our users)
    try {
      const localAccount = await prisma.mobileUserAccount.findFirst({
        where: { accountNumber: accountNumber },
        include: {
          mobileUser: {
            include: {
              profile: true,
            },
          },
        },
      });

      if (localAccount && localAccount.holderName && localAccount.accountStatus) {
        console.log(`✅ DB hit for account lookup: ${accountNumber}`);
        return {
          ok: true,
          data: {
            accountNumber: localAccount.accountNumber,
            holderName: localAccount.holderName,
            categoryId: localAccount.categoryId || "",
            categoryName: localAccount.categoryName || "",
            accountStatus: localAccount.accountStatus,
            currency: localAccount.currency || getRegionCurrency(region),
            openingDate: localAccount.openingDate || "",
            nickName: localAccount.nickName || undefined,
            onlineLimit: localAccount.onlineLimit || undefined,
            // Construct customer object from profile if available
            customer: localAccount.mobileUser?.profile ? {
              id: 0, // Not stored in local DB usually
              firstName: localAccount.mobileUser.profile.firstName || "",
              lastName: localAccount.mobileUser.profile.lastName || "",
              phoneNumber: normalizePhoneNumber(localAccount.mobileUser.phoneNumber || localAccount.mobileUser.profile?.secondaryPhone, region),
              email: localAccount.mobileUser.profile.email || "",
              dateOfBirth: "",
              street: localAccount.mobileUser.profile.address || "",
              town: localAccount.mobileUser.profile.city || "",
              maritalStatus: "",
              employmentStatus: "",
            } : undefined,
          },
        };
      }
    } catch (err) {
      console.error("DB lookup failed, falling back to T24:", err);
    }

    // 2. Fallback to T24 (Cached in Redis or live API)
    const response = await this.getAccountDetails(accountNumber);

    if (!response || !response.body || response.body.length === 0) {
      return {
        ok: false,
        error: "Failed to fetch account details from T24",
      };
    }

    const account = response.body[0];
    const accountDetail = account.accountDetails?.[0];
    const customerDetail = account.customerDetails?.[0];

    return {
      ok: true,
      data: {
        accountNumber: accountDetail?.accountID?.[0] || accountNumber,
        holderName: account.holderName || "",
        categoryId: account.categoryId || "", // T24 category ID (e.g., "1001", "6015")
        categoryName: account.categoryName || "",
        accountStatus: account.accountStatus || "",
        currency: accountDetail?.accountCurrency?.[0] || getRegionCurrency(region),
        openingDate: account.openingDate || "",
        nickName: account.nickName,
        onlineLimit: account.onlineLimit,
        positionType: account.positionType,
        hvt: account.HVT,
        dateFrom: account.dateFrom,
        dateTo: account.dateTo,
        customer: customerDetail ? {
          id: account.CUSTOMER || 0,
          firstName: customerDetail.firstName?.[0] || "",
          lastName: customerDetail.lastName?.[0] || "",
          phoneNumber: normalizePhoneNumber(customerDetail.phoneNumber?.[0], region),
          email: customerDetail.email?.[0] || "",
          dateOfBirth: customerDetail.dateOfBirth?.[0] || "",
          street: customerDetail.street?.[0] || "",
          town: customerDetail.townCountry?.[0] || "",
          maritalStatus: customerDetail.maritalStatus?.[0] || "",
          employmentStatus: customerDetail.employmentStatus?.[0] || "",
          customerType: customerDetail.customerType?.[0],
        } : undefined,
      },
    };
  }

  /**
   * Test connection by fetching test account details
   */
  async testConnection(): Promise<boolean> {
    try {
      const testAccount = process.env.T24_TEST_ACCOUNT || "1520000114607";
      const data = await this.getAccountDetails(testAccount);
      return data !== null && data.body.length > 0;
    } catch (error) {
      console.error("❌ T24 account details connection test failed:", error);
      return false;
    }
  }
}

// Singleton instance
export const t24AccountDetailsService = new T24AccountDetailsService();
