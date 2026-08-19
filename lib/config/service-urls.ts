/**
 * Region-aware full service URLs for all core-banking operations.
 *
 * Each region maps every supported operation to its complete URL (base + path),
 * so no service file needs to know about base URLs or path conventions.
 *
 * Malawi:     T24 / ESB stack    (ESB_BASE_URL)
 * Mozambique: IRIS / T24 stack   (MOZ_IRIS_BASE_URL + fdh containers)
 */

import { ESB_BASE_URL } from "@/lib/config/esb-config";
import { MOZ_IRIS_BASE_URL, MOZ_IRIS_CONTAINERS } from "@/lib/config/moz-config";
import { ConfigurationService } from "@/lib/services/configuration-service";
import type { Region } from "@/lib/config/region-config";

const ESB = ESB_BASE_URL;
const IRIS = MOZ_IRIS_BASE_URL;
const REF = `${IRIS}/${MOZ_IRIS_CONTAINERS.reference}/api/v1.0.0/reference`;

/** Direct T24 backend (bypasses WSO2). Set T24_DIRECT_URL to override. */
const T24 = (process.env.T24_DIRECT_URL || "http://172.25.136.154:9090").replace(/\/$/, "");

export interface CoreBankingUrls {
  customerAccounts: (customerId: string, pageToken?: string) => string;
  customerDetails: (customerId: string) => string;
  accountDetails: (accountId: string) => string;
  accountBalance: (accountId: string) => string;
  accountStatement: (accountId: string, params?: Record<string, string>) => string;
  accountTransactions: (accountId: string) => string;
}

export const REGION_URLS: Record<Region, CoreBankingUrls> = {
  malawi: {
    customerAccounts: (id, pt) =>
      `${T24}/customerAccountRep/api/v1.0.0/party/api/${id}${pt ? `?page_token=${encodeURIComponent(pt)}` : ""}`,
    customerDetails: (id) => `${T24}/customerAccountRep/api/v1.0.0/party/api/${id}`,
    accountDetails: (id) => `${T24}/getAccount/api/v1.0.0/party/get/account/${id}`,
    accountBalance: (id) => `${T24}/getAccountBalance2/api/v1.0.0/party/ws/account/balances/${id}`,
    accountStatement: (id, p) => {
      const qs = new URLSearchParams({ accountId: id, ...p }).toString();
      return `${T24}/TransactionProcessor/api/v1.0.0/party/statement?${qs}`;
    },
    accountTransactions: (id) => `${T24}/TransactionProcessor/api/v1.0.0/party/statement/${id}`,
  },
  mozambique: {
    customerAccounts: (id) => `${REF}/customers/customers/details/${id}`,
    customerDetails: (id) => `${REF}/customers/customers/details/${id}`,
    accountDetails: (id) => `${REF}/accounts/accountDetails/${id}`,
    accountBalance: (id) => `${REF}/accounts/account/balance/${id}`,
    accountStatement: (id, p) => {
      const qs = p ? `?${new URLSearchParams(p).toString()}` : "";
      return `${REF}/accounts/statement/${id}${qs}`;
    },
    accountTransactions: (id) => `${REF}/accounts/transactions/${id}/10`,
  },
};

/** Returns the full-URL config for the active region. */
export async function getActiveServiceUrls(): Promise<CoreBankingUrls> {
  const region = await ConfigurationService.getRegion();
  return REGION_URLS[region];
}

/**
 * Returns the HTTP client for the active region.
 * Malawi  → ESBClient  (Basic Auth)
 * Mozambique → IrisClient (custom IRIS headers)
 */
export async function getActiveCoreClient() {
  const region = await ConfigurationService.getRegion();
  if (region === "mozambique") {
    const { IrisClient } = await import("@/lib/services/moz/client");
    return new IrisClient();
  }
  const { ESBClient } = await import("@/lib/services/shared/esb-client");
  return new ESBClient();
}
