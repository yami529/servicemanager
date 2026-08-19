/**
 * Malawi core-banking implementation.
 *
 * Wraps the existing T24/ESB services and normalises their responses to the
 * standard CoreBankingService shapes.  No T24 field names leak outside this file.
 */

import { t24AccountsService } from "./accounts";
import { t24AccountDetailsService } from "./account-details";
import { t24BalanceService } from "./balance";
import { t24StatementService } from "./statement";
import { t24TransactionsService } from "./transactions";
import { mwiTransferFunds } from "./transfer";
import type {
  CoreBankingService,
  CoreBankingResult,
  AccountDetails,
  AccountBalance,
  AccountStatement,
  StatementTransaction,
  CustomerAccount,
  CustomerAccountPage,
  TransferRequest,
  TransferResult,
} from "@/lib/services/core-banking";
import type { NormalizedMiniStatementTxn } from "@/lib/services/mini-statement-normalizer";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { getRegionCurrency } from "@/lib/config/region-config";

export class MalawiCoreBankingService implements CoreBankingService {
  async getCustomerAccounts(
    customerId: string,
    pageToken?: string
  ): Promise<CoreBankingResult<CustomerAccountPage>> {
    const data = await t24AccountsService.getCustomerAccounts(customerId, pageToken);

    if (!data) {
      return { ok: false, error: "Failed to fetch accounts from T24" };
    }

    const rawAccounts = data.body.map((a) => a["ACCOUNT.ID"]).filter(Boolean);

    const enriched = await Promise.allSettled(
      rawAccounts.map(async (accountId) => {
        const details = await t24AccountDetailsService.getAccountDetails(accountId);
        if (!details?.body?.[0]) return { accountId } as CustomerAccount;

        const info = details.body[0];
        const currency = info.accountDetails?.[0]?.accountCurrency?.[0];

        return {
          accountId,
          customerId: String(info.CUSTOMER ?? ""),
          category: info.categoryId ?? "",
          currency: currency ?? "",
          title: info.holderName ?? "",
        } satisfies CustomerAccount;
      })
    );

    const accounts: CustomerAccount[] = enriched.map((r) =>
      r.status === "fulfilled" ? r.value : { accountId: "" }
    );

    const hasMore =
      data.header.total_size > data.header.page_start + data.body.length - 1;

    return {
      ok: true,
      data: {
        accounts,
        hasMore,
        nextPageToken: hasMore ? data.header.page_token || undefined : undefined,
        totalSize: data.header.total_size,
      },
    };
  }

  async getFormattedDetails(accountNumber: string): Promise<CoreBankingResult<AccountDetails>> {
    return t24AccountDetailsService.getAccountDetailsFormatted(accountNumber);
  }

  async getBalance(accountNumber: string): Promise<CoreBankingResult<AccountBalance>> {
    const [result, region] = await Promise.all([
      t24BalanceService.getAccountBalanceExtended(accountNumber),
      ConfigurationService.getRegion(),
    ]);
    if (!result.ok) {
      return { ok: false, error: result.error };
    }
    return {
      ok: true,
      data: {
        workingBalance: result.workingBalance!,
        availableBalance: result.availableBalance!,
        clearedBalance: result.clearedBalance!,
        onlineActualBalance: result.onlineActualBalance!,
        currency: result.currency_id || getRegionCurrency(region),
      },
    };
  }

  async invalidateBalance(accountNumber: string): Promise<void> {
    await t24BalanceService.invalidateBalanceCache(accountNumber);
  }

  async getStatement(
    accountNumber: string,
    fromDate: string,
    toDate: string
  ): Promise<CoreBankingResult<AccountStatement>> {
    const result = await t24StatementService.getAccountStatement({
      accountNumber,
      startDate: fromDate,
      endDate: toDate,
    });

    if (!result.success) {
      return { ok: false, error: result.message || result.errorCode };
    }

    return {
      ok: true,
      data: {
        transactions: result.transactions,
        openingBalance: result.openingBalance,
        closingBalance: result.closingBalance,
        currency: result.currency,
      },
    };
  }

  async getTransactions(
    accountNumber: string
  ): Promise<CoreBankingResult<{ transactions: NormalizedMiniStatementTxn[] }>> {
    const result = await t24TransactionsService.getAccountTransactions(accountNumber);

    if (result.status === "error") {
      return { ok: false, error: result.error };
    }

    return {
      ok: true,
      data: { transactions: result.transactions || [] },
    };
  }

  async getTransactionByReference(
    accountNumber: string,
    reference: string
  ): Promise<CoreBankingResult<StatementTransaction>> {
    // T24/ESB for Malawi does not expose a single-transaction-by-reference
    // endpoint, so we scan the recent mini-statement for the matching reference.
    const result = await this.getTransactions(accountNumber);
    if (!result.ok) {
      return { ok: false, error: result.error || "Failed to fetch transactions from T24" };
    }

    const match = result.data?.transactions.find((tx) => tx.reference === reference);
    if (!match) {
      return { ok: false, error: "Transaction not found in T24 mini-statement" };
    }

    const parseDecimal = (value: string | undefined): number | undefined => {
      if (value === undefined || value === null) return undefined;
      const cleaned = String(value).replace(/,/g, "").trim();
      if (cleaned === "" || isNaN(Number(cleaned))) return undefined;
      return parseFloat(cleaned);
    };

    return {
      ok: true,
      data: {
        date: match.transactionDate,
        valueDate: match.valueDate,
        description: match.description,
        debit: parseDecimal(match.debitAmount),
        credit: parseDecimal(match.creditAmount),
        balance: parseDecimal(match.balance) ?? 0,
        reference: match.reference,
        narration: match.narrative,
      },
    };
  }

  async transferFunds(request: TransferRequest): Promise<TransferResult> {
    return mwiTransferFunds(request);
  }
}
