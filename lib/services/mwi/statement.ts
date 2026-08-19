/**
 * T24 Statement Service
 *
 * Retrieves account statements (transaction history) from T24 ESB
 */

import { getActiveServiceUrls, getActiveCoreClient } from "@/lib/config/service-urls";
import { formatT24Error } from "@/lib/utils/t24-errors";
import { getRegionCurrency } from "@/lib/config/region-config";
import { ConfigurationService } from "@/lib/services/configuration-service";

export interface T24StatementRequestParams {
    accountNumber: string;
    startDate: string; // YYYY-MM-DD
    endDate: string; // YYYY-MM-DD
}

export interface T24StatementTransaction {
    date: string; // Transaction date
    valueDate: string; // Value date
    description: string;
    debit?: number;
    credit?: number;
    balance: number;
    reference: string;
    narration?: string;
}

export interface T24StatementResponse {
    success: boolean;
    transactions: T24StatementTransaction[];
    openingBalance?: number;
    closingBalance?: number;
    currency: string;
    message?: string;
    errorCode?: string;
}

/**
 * Parse T24 amount string (e.g. "1,823,612.14") into a number
 */
function parseT24Amount(amount: string | undefined): number | undefined {
    if (!amount) return undefined;
    const clean = amount.replace(/,/g, "");
    const val = parseFloat(clean);
    return isNaN(val) ? undefined : val;
}

/**
 * Convert YYYY-MM-DD to YYYYMMDD for T24 API
 */
function toT24DateFormat(dateStr: string): string {
    return dateStr.replace(/-/g, "");
}

export class T24StatementService {
    /**
     * Get account statement from the active core-banking system
     */
    async getAccountStatement(
        params: T24StatementRequestParams
    ): Promise<T24StatementResponse> {
        const region = await ConfigurationService.getRegion();
        const regionCurrency = getRegionCurrency(region);

        try {
            const fromDate = toT24DateFormat(params.startDate);
            const toDate = toT24DateFormat(params.endDate);

            const [client, urls] = await Promise.all([getActiveCoreClient(), getActiveServiceUrls()]);
            const endpointPath = urls.accountStatement(params.accountNumber, { fromDate, toDate });

            console.log("[T24StatementService] Fetching statement from core banking", {
                accountNumber: params.accountNumber,
                startDate: params.startDate,
                endDate: params.endDate,
                endpointPath,
            });

            const result = await client.get<any>(endpointPath);

            if (!result.ok) {
                const errorData = result.data;
                const code = errorData?.code || "";
                const message = (errorData?.message || "").toLowerCase();
                const type = errorData?.type || "";

                const isNoRecords =
                    code === "TGVCP-007" ||
                    message.includes("no records") ||
                    message.includes("no transactions") ||
                    message.includes("not found that matched") ||
                    (result.status === 404 && type === "BUSINESS");

                if (isNoRecords) {
                    console.log(`[T24StatementService] No transactions found for ${params.accountNumber} in range ${params.startDate}–${params.endDate}`);
                    return {
                        success: true,
                        transactions: [],
                        currency: regionCurrency,
                        message: "No transactions found for this account in the selected date range",
                    };
                }

                const { message: errorMessage, code: errorCode } = formatT24Error(result);

                console.error("[T24StatementService] T24 statement fetch failed", {
                    status: result.status,
                    errorCode,
                    message: errorMessage,
                    response: result.data || result.raw,
                });

                return {
                    success: false,
                    transactions: [],
                    currency: regionCurrency,
                    message: errorMessage,
                    errorCode,
                };
            }

            const responseJson = result.data;

            if (responseJson.header?.status !== "success") {
                console.error("[T24StatementService] T24 returned non-success status:", responseJson.header?.status);
                return {
                    success: false,
                    transactions: [],
                    currency: regionCurrency,
                    message: `T24 returned status: ${responseJson.header?.status}`,
                };
            }

            // Validate response belongs to requested account
            if (responseJson.body?.[0]?.accountId && responseJson.body[0].accountId !== params.accountNumber) {
                console.error(`[T24StatementService] Account mismatch: requested ${params.accountNumber}, got ${responseJson.body[0].accountId}`);
                return {
                    success: false,
                    transactions: [],
                    currency: regionCurrency,
                    message: "Account mismatch in T24 response",
                };
            }

            const audit = responseJson.header?.audit;
            if (audit?.T24_time > 5000) {
                console.warn(`[T24StatementService] Slow T24 statement query: ${params.accountNumber} took ${audit.T24_time}ms`);
            }

            // Parse T24 response — transactions are in body array directly
            const transactions = this.parseT24Transactions(responseJson);

            // The new API does not return summary-level opening/closing balances.
            // Each transaction carries its own closingBalance (balance after the txn).
            // We derive summary closingBalance from the last transaction if available.
            const lastTxn = transactions[transactions.length - 1];
            const closingBalance = lastTxn?.balance;

            console.log("[T24StatementService] Statement retrieved successfully", {
                transactionCount: transactions.length,
                closingBalance,
            });

            return {
                success: true,
                transactions,
                closingBalance,
                currency: responseJson.body?.[0]?.currency || regionCurrency,
            };
        } catch (error) {
            console.error("[T24StatementService] Statement fetch error:", error);
            const { message, code } = formatT24Error(error);
            return {
                success: false,
                transactions: [],
                currency: regionCurrency,
                message: message || (error instanceof Error ? error.message : "Unknown error"),
                errorCode: code || "T24_ERROR",
            };
        }
    }

    /**
     * Parse T24 transaction response into our normalized format.
     * Handles both the old body.transactions shape and the new body[] shape.
     */
    private parseT24Transactions(responseJson: any): T24StatementTransaction[] {
        try {
            // New API: transactions are in body array directly
            // Old API: transactions were in body.transactions
            const rawTransactions: any[] =
                Array.isArray(responseJson?.body)
                    ? responseJson.body
                    : responseJson?.body?.transactions ||
                      responseJson?.transactions ||
                      [];

            return rawTransactions.map((tx: any) => {
                // Extract narrative from narratives array if present
                const narrativeFromArray = tx.narratives?.[0]?.narrative;
                let narrative =
                    narrativeFromArray || tx.narration || tx.narrative || "";

                // T24 sends placeholders like ":", "/", "-" for empty narrations
                const isPlaceholder = /^[:/\-]+$/.test(narrative.trim());
                if (isPlaceholder) narrative = "";

                const description =
                    tx.description || tx.transactionCode || narrative || "";

                return {
                    date: tx.bookingDate || tx.transactionDate || tx.date || "",
                    valueDate: tx.valueDate || tx.bookingDate || tx.transactionDate || tx.date || "",
                    description,
                    debit: parseT24Amount(tx.debitAmount),
                    credit: parseT24Amount(tx.creditAmount),
                    balance: parseT24Amount(tx.closingBalance || tx.balance || tx.runningBalance || "0") ?? 0,
                    reference: tx.transactionReference || tx.reference || tx.transactionId || "",
                    narration: narrative || description,
                };
            });
        } catch (error) {
            console.error("[T24StatementService] Failed to parse transactions", error);
            return [];
        }
    }
}

// Export singleton instance
export const t24StatementService = new T24StatementService();
