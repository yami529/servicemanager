/**
 * T24 Account Transactions API Integration
 * 
 * Fetches transaction history for an account from T24 Core Banking System
 * Based on Elixir implementation: lib/service_manager/services/t24/messages/get_account_transactions.ex
 * 
 * Endpoint: GET {ESB_BASE_URL}/api/esb/statement/1.0/party/statement/{accountId}
 * Auth: Basic Auth (username:password)
 * See lib/config/esb-config.ts for URL configuration
 */

import { getActiveServiceUrls, getActiveCoreClient } from "@/lib/config/service-urls";
import { formatT24Error } from "@/lib/utils/t24-errors";
import { getRegionCurrency } from "@/lib/config/region-config";
import { MINI_STATEMENT_LIMIT, NormalizedMiniStatementTxn, parseRawDateForSort, normalizeMiniStatementTransaction } from '@/lib/services/mini-statement-normalizer';
import { ConfigurationService } from '@/lib/services/configuration-service';

export interface T24Transaction {
  transactionId: string;
  accountNumber: string;
  transactionDate: string;
  valueDate: string;
  amount: string;
  debitAmount?: string;
  creditAmount?: string;
  type: string;
  description: string;
  reference: string;
  balance?: string;
  currency: string;
  status?: string;
  narrative?: string;
  [key: string]: any;
}

interface T24TransactionsResponse {
  status?: string;
  transactions?: NormalizedMiniStatementTxn[];
  error?: string;
  errorCode?: string;
  message?: string;
}

export class T24TransactionsService {
  /**
   * Check if an error indicates "no records found"
   * T24 returns 404 with code TGVCP-007 for empty results
   */
  private isNoRecordsError(
    statusCode: number,
    errorData: any
  ): boolean {
    const code = errorData?.code || "";
    const message = (errorData?.message || "").toLowerCase();
    const type = errorData?.type || "";

    return (
      code === "TGVCP-007" ||
      message.includes("no records") ||
      message.includes("no transactions") ||
      message.includes("not found that matched") ||
      (statusCode === 404 && type === "BUSINESS")
    );
  }

  /**
   * Get transaction history for an account (Mini Statement)
   * Endpoint: GET /api/esb/statement/1.0/party/statement/{accountId}
   */
  async getAccountTransactions(
    accountNumber: string
  ): Promise<T24TransactionsResponse> {
    if (!accountNumber || accountNumber.trim() === "") {
      return {
        status: "error",
        error: "Invalid account number format",
        transactions: [],
      };
    }

    try {
      const [client, urls] = await Promise.all([getActiveCoreClient(), getActiveServiceUrls()]);
      const endpoint = urls.accountTransactions(accountNumber);

      console.log(`🔄 Fetching transactions from T24 for account: ${accountNumber}`);

      const result = await client.get(endpoint);

      if (!result.ok) {
        console.error(
          `❌ T24 API error: ${result.status} ${result.statusText}`
        );

        // Check for specific T24 "no records found" error
        if (this.isNoRecordsError(result.status, result.data)) {
          console.log(`ℹ️  No transactions found for account ${accountNumber}`);
          return {
            status: "success",
            transactions: [],
            message: "No transactions found for this account",
          };
        }

        const { message: errorMessage, code: errorCode } = formatT24Error(result);

        return {
          status: "error",
          error: errorMessage,
          errorCode,
          transactions: [],
        };
      }

      const data = result.data;

      if (data.header?.status !== "success") {
        // T24 returns HTTP 200 with header.status === "failed" for "no records"
        // (e.g., error.code === "TGVCP-007"). Treat this as success with empty results.
        if (this.isNoRecordsError(data.error?.code, data.error)) {
          console.log(`ℹ️  No transactions found for account ${accountNumber}`);
          return {
            status: "success",
            transactions: [],
            message: "No transactions found for this account",
          };
        }

        console.error(`❌ T24 API returned non-success status: ${data.header?.status}`);
        return {
          status: "error",
          error: `T24 returned status: ${data.header?.status}`,
          transactions: [],
        };
      }

      // Validate response belongs to requested account
      if (data.body?.[0]?.accountId && data.body[0].accountId !== accountNumber) {
        console.error(`❌ T24 account mismatch: requested ${accountNumber}, got ${data.body[0].accountId}`);
        return {
          status: "error",
          error: "Account mismatch in T24 response",
          transactions: [],
        };
      }

      const audit = data.header.audit;
      if (audit?.T24_time > 2000) {
        console.warn(`⚠️ Slow T24 transactions query: ${accountNumber} took ${audit.T24_time}ms`);
      }

      // Handle different T24 response formats
      let transactions: T24Transaction[] = [];

      if (Array.isArray(data)) {
        transactions = data;
      } else if (data.transactions && Array.isArray(data.transactions)) {
        transactions = data.transactions;
      } else if (data.body && Array.isArray(data.body)) {
        transactions = data.body;
      } else {
        console.error("❌ Invalid T24 response: unexpected format", data);
        return {
          status: "error",
          error: "Invalid response format from T24",
          transactions: [],
        };
      }

      console.log(`✅ Found ${transactions.length} transactions for account ${accountNumber}`);

      return {
        status: "success",
        transactions: await this.normalizeTransactions(transactions, accountNumber),
      };
    } catch (error: any) {
      console.error(`❌ T24 transactions fetch failed for ${accountNumber}:`, error);
      
      const { message, code } = formatT24Error(error);

      return {
        status: "error",
        error: message || "Unknown error occurred",
        errorCode: code,
        transactions: [],
      };
    }
  }

  /**
   * Normalize transactions to a consistent format
   * Handles different field naming conventions from T24
   *
   * 1. Sort ALL raw transactions by BookingDate descending
   * 2. Slice to MINI_STATEMENT_LIMIT before normalizing
   * 3. Map survivors through normalizeMiniStatementTransaction
   */
  private async normalizeTransactions(
    rawTransactions: any[],
    accountNumber: string
  ): Promise<NormalizedMiniStatementTxn[]> {
    const region = await ConfigurationService.getRegion();
    const regionCurrency = getRegionCurrency(region);

    // 1. Sort raw — cheap, no normalization yet.
    //    T24 sends oldest→newest; we want newest→oldest.
    //    Secondary sort by original index descending preserves intra-day order.
    const rawSorted = rawTransactions
      .map((txn, i) => ({ txn, i }))
      .sort((a, b) => {
        const dateA = parseRawDateForSort(
          a.txn.BookingDate || a.txn.bookingDate || a.txn.transactionDate || ''
        );
        const dateB = parseRawDateForSort(
          b.txn.BookingDate || b.txn.bookingDate || b.txn.transactionDate || ''
        );
        if (dateB !== dateA) return dateB - dateA;
        return b.i - a.i;
      });

    // 2. Slice to limit BEFORE normalizing — don't waste work on discarded rows.
    // 3. Normalize only what we keep.
    const limit = await ConfigurationService.getMiniStatementLimit();
    return rawSorted
      .slice(0, limit)
      .map(({ txn }) => {
        // Strip trailing +/- from Amount and infer direction
        let rawAmount: string =
          txn.Amount || txn.amount || txn.AMOUNT || txn.transactionAmount || '0';
        let typeSuffix = '';
        if (typeof rawAmount === 'string') {
          if (rawAmount.endsWith('-')) {
            typeSuffix = 'debit';
            rawAmount = rawAmount.slice(0, -1);
          } else if (rawAmount.endsWith('+')) {
            typeSuffix = 'credit';
            rawAmount = rawAmount.slice(0, -1);
          }
        }

        // Field-name mapping — handles all T24 naming variants.
        // BookingDate (capital B) is the actual T24 mini-statement field name.
        const bookingDate =
          txn.BookingDate || txn.bookingDate || txn.BOOKING_DATE || txn['Booking Date'] || '';

        const transactionDate =
          txn.transactionDate || txn.date || txn.transaction_date || bookingDate || '';

        const valueDate =
          txn.valueDate || txn.value_date || txn.VALUE_DATE || txn['Value Date'] || transactionDate;

        const debitAmount: string | undefined =
          txn.debitAmount || txn.debit_amount || txn.DEBIT_AMOUNT ||
          (typeSuffix === 'debit' ? rawAmount : undefined);

        const creditAmount: string | undefined =
          txn.creditAmount || txn.credit_amount || txn.CREDIT_AMOUNT ||
          (typeSuffix === 'credit' ? rawAmount : undefined);

        const type: string =
          txn.type || txn.transactionType || txn.transaction_type || txn.TRANSACTION_TYPE ||
          typeSuffix || (debitAmount ? 'debit' : creditAmount ? 'credit' : 'unknown');

        const description: string =
          txn.Description || txn.description || txn.narrative || txn.NARRATIVE || txn.details || '';

        const reference: string =
          txn.transactionReference || txn.Reference || txn.reference || txn.ref || txn.REFERENCE || txn.transRef || '';

        const balance: string | undefined =
          txn.balance || txn.BALANCE || txn.runningBalance || undefined;

        const currency: string =
          txn.currency || txn.CURRENCY || txn.currencyCode || regionCurrency;

        const transactionId: string =
          txn.transactionId || txn.id || txn.transaction_id || txn.TRANSACTION_ID ||
          txn.transRef || txn['Transaction ID'] || '';

        return normalizeMiniStatementTransaction({
          transactionId,
          accountNumber,
          transactionDate,
          valueDate,
          amount: String(rawAmount),
          debitAmount: debitAmount ? String(debitAmount) : undefined,
          creditAmount: creditAmount ? String(creditAmount) : undefined,
          type,
          description,
          reference,
          balance: balance ? String(balance) : undefined,
          currency,
          status: txn.status || txn.STATUS || undefined,
          narrative: description,
        }, currency);
      });
  }

  /**
   * Test connection by fetching transactions for a test account
   */
  async testConnection(): Promise<boolean> {
    try {
      const testAccount = process.env.T24_TEST_ACCOUNT || "1010100007998";
      const result = await this.getAccountTransactions(testAccount);
      return result.status === "success";
    } catch (error) {
      console.error("❌ T24 transactions connection test failed:", error);
      return false;
    }
  }
}

// Singleton instance
export const t24TransactionsService = new T24TransactionsService();
