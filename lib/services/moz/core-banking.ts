/**
 * Mozambique core-banking implementation.
 *
 * Wraps IrisReferenceService and normalises every IRIS response to the
 * standard CoreBankingService shapes.  No IRIS-specific field names leak
 * outside this file.
 */

import { TransferType } from "@prisma/client";
import { irisReferenceService } from "./reference";
import { irisOrderService } from "./orders";
import { normalizePhoneNumber } from "@/lib/utils/phone";
import { formatT24Error } from "@/lib/utils/t24-errors";
import { prisma } from "@/lib/db/prisma";
import { redis } from "@/lib/db/redis";
import {
  normalizeMiniStatementTransaction,
  parseRawDateForSort,
} from "@/lib/services/mini-statement-normalizer";
import { ConfigurationService } from "@/lib/services/configuration-service";
import { getRegionCurrency } from "@/lib/config/region-config";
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
import type { FundsTransferBody } from "./orders";

const BALANCE_CACHE_TTL = parseInt(process.env.IRIS_BALANCE_CACHE_TTL || "30", 10); // seconds
const BALANCE_CACHE_KEY_PREFIX = "iris:balance:";

function formatIrisDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}${month}${day}`;
}

function balanceCacheKey(accountNumber: string): string {
  return `${BALANCE_CACHE_KEY_PREFIX}${accountNumber}`;
}

function normalizeDecimal(value: string | number | undefined): string {
  if (value === undefined || value === null) return "0";
  const cleaned = String(value).replace(/,/g, "").trim();
  if (cleaned === "" || isNaN(Number(cleaned))) return "0";
  return cleaned;
}

async function writeBalanceToDb(
  accountNumber: string,
  balance: AccountBalance
): Promise<void> {
  try {
    await prisma.mobileUserAccount.updateMany({
      where: { accountNumber },
      data: {
        balance: normalizeDecimal(balance.availableBalance) || "0",
        workingBalance: normalizeDecimal(balance.workingBalance),
        availableBalance: normalizeDecimal(balance.availableBalance),
        clearedBalance: normalizeDecimal(balance.clearedBalance),
        updatedAt: new Date(),
      },
    });
  } catch (error) {
    console.error(`[MozCoreBanking] Failed to write balance for ${accountNumber}:`, error);
  }
}

async function cacheBalance(
  accountNumber: string,
  balance: AccountBalance
): Promise<void> {
  try {
    await redis.set(
      balanceCacheKey(accountNumber),
      JSON.stringify(balance),
      "EX",
      BALANCE_CACHE_TTL
    );
  } catch (error) {
    console.warn(`[MozCoreBanking] Failed to cache balance for ${accountNumber}:`, error);
  }
}

async function getCachedBalance(accountNumber: string): Promise<AccountBalance | null> {
  try {
    const cached = await redis.get(balanceCacheKey(accountNumber));
    if (cached) {
      return JSON.parse(cached) as AccountBalance;
    }
  } catch (error) {
    console.warn(`[MozCoreBanking] Failed to read cached balance for ${accountNumber}:`, error);
  }
  return null;
}

async function invalidateCachedBalance(accountNumber: string): Promise<void> {
  try {
    await redis.del(balanceCacheKey(accountNumber));
  } catch (error) {
    console.warn(`[MozCoreBanking] Failed to invalidate balance cache for ${accountNumber}:`, error);
  }
}

function isIrisNoRecordsError(error: any): boolean {
  if (!error) return false;
  const code = error.code || error.error?.code || error.errorDetails?.[0]?.code;
  const message = (error.message || error.error?.message || error.errorDetails?.[0]?.message || "").toLowerCase();
  return (
    code === "TGVCP-007" ||
    message.includes("no records") ||
    message.includes("no transactions")
  );
}

function extractIrisErrorMessage(error: any): string {
  const details = error?.errorDetails;
  if (Array.isArray(details) && details.length > 0) {
    return details.map((d: any) => d.message).filter(Boolean).join("; ");
  }
  return error?.message || "";
}

function extractIrisOverrideMessage(data: any): string {
  const overrides = data?.override?.overrideDetails;
  if (Array.isArray(overrides) && overrides.length > 0) {
    return overrides.map((o: any) => o.description || o.message || o.code).filter(Boolean).join("; ");
  }
  return "";
}

function extractIrisErrorCode(error: any): string {
  const details = error?.errorDetails;
  if (Array.isArray(details) && details.length > 0) {
    return details[0].code || "IRIS_ERROR";
  }
  return error?.code || "IRIS_ERROR";
}

function extractIrisOverrideCode(data: any): string {
  const overrides = data?.override?.overrideDetails;
  if (Array.isArray(overrides) && overrides.length > 0) {
    return overrides[0].code || "IRIS_OVERRIDE";
  }
  return "IRIS_OVERRIDE";
}

function normalizeIrisStatementTransactions(body: any[], accountCurrency: string): StatementTransaction[] {
  return body.map((tx: any) => ({
    date: tx.bookingDate || tx.transactionDate || tx.date || "",
    valueDate: tx.valueDate || tx.bookingDate || tx.transactionDate || "",
    description: tx.description || tx.narrative || tx.remittanceInformation || tx.transactionCode || "",
    debit:
      tx.debitAmount !== undefined
        ? parseFloat(String(tx.debitAmount).replace(/,/g, ""))
        : tx.debit !== undefined
        ? parseFloat(String(tx.debit).replace(/,/g, ""))
        : undefined,
    credit:
      tx.creditAmount !== undefined
        ? parseFloat(String(tx.creditAmount).replace(/,/g, ""))
        : tx.credit !== undefined
        ? parseFloat(String(tx.credit).replace(/,/g, ""))
        : undefined,
    balance: parseFloat(String(tx.closingBalance || tx.balance || "0").replace(/,/g, "")) || 0,
    reference: tx.transactionReference || tx.reference || tx.transactionId || "",
    narration: tx.narrative || tx.remittanceInformation || tx.description || "",
  }));
}

export class MozCoreBankingService implements CoreBankingService {
  async getCustomerAccounts(
    customerId: string,
    _pageToken?: string
  ): Promise<CoreBankingResult<CustomerAccountPage>> {
    const result = await irisReferenceService.getCustomerAccounts(customerId);

    if (!result.ok || !Array.isArray(result.data?.body) || result.data.body.length === 0) {
      const err = result.data?.error?.errorDetails?.[0];
      return { ok: false, error: err?.message || "No accounts found for customer in IRIS" };
    }

    const region = await ConfigurationService.getRegion();
    const regionCurrency = getRegionCurrency(region);

    const accounts: CustomerAccount[] = result.data.body.map((a: any) => ({
      accountId: a.Account,
      customerId,
      category: a.category,
      currency: a.currency || regionCurrency,
      title: a.accountName,
    }));

    return {
      ok: true,
      data: {
        accounts,
        hasMore: false,
        totalSize: (result.data.header as any)?.total_size ?? accounts.length,
      },
    };
  }

  async getFormattedDetails(accountNumber: string): Promise<CoreBankingResult<AccountDetails>> {
    // Step 1: account details by account number (IRIS 5.1)
    const acctResult = await irisReferenceService.getAccountDetails(accountNumber);

    if (!acctResult.ok || !acctResult.data?.body?.[0]) {
      const err = acctResult.data?.error?.errorDetails?.[0];
      return { ok: false, error: err?.message || "Account not found in IRIS" };
    }

    const region = await ConfigurationService.getRegion();
    const regionCurrency = getRegionCurrency(region);

    const a = acctResult.data.body[0];
    const details: AccountDetails = {
      accountNumber: a.accountId || accountNumber,
      holderName: "",
      categoryId: a.productId || "",
      categoryName: a.displayName || a.accountTitle || "",
      accountStatus: a.status || "Active",
      currency: a.currency || regionCurrency,
      openingDate: a.accountOpeningDate || "",
    };

    // Step 2: customer details using the customerId embedded in the account (IRIS 5.14)
    const customerId = a.customers?.[0]?.customerId;
    if (customerId) {
      const custResult = await irisReferenceService.getCustomerDetails(customerId);
      if (custResult.ok && custResult.data?.body?.[0]) {
        const c = custResult.data.body[0];
        const nameParts = (c.name || "").trim().split(/\s+/);
        const firstName = nameParts[0] || "";
        const lastName = nameParts.slice(1).join(" ");
        const phoneNumber = normalizePhoneNumber(
          c.mobilePhoneNumber || c.officePhoneNumber,
          "mozambique"
        );
        details.holderName = c.name || "";
        details.customer = {
          id: parseInt(customerId, 10) || 0,
          firstName,
          lastName,
          phoneNumber,
          email: "",
          dateOfBirth: c.dateOfBirth || "",
          street: c.addressDetails || c.street || "",
          town: c.residence || "",
          maritalStatus: "",
          employmentStatus: "",
          customerType: c.customerType,
        };
      }
    }

    return { ok: true, data: details };
  }

  async getBalance(accountNumber: string): Promise<CoreBankingResult<AccountBalance>> {
    const cached = await getCachedBalance(accountNumber);
    if (cached) {
      console.log(`✅ [MozCoreBanking] Cache hit for balance: ${accountNumber}`);
      return { ok: true, data: cached };
    }

    const result = await irisReferenceService.getAccountDetails(accountNumber);

    if (!result.ok || !result.data?.body?.[0]) {
      const err = result.data?.error?.errorDetails?.[0];
      return { ok: false, error: err?.message || "Account not found in IRIS" };
    }

    const a = result.data.body[0];
    const working = a.workingBalance || a.availableBalance || a.currentBalance || "0";
    const available = a.availableBalance || working;

    const balance: AccountBalance = {
      workingBalance: normalizeDecimal(working),
      availableBalance: normalizeDecimal(available),
      clearedBalance: normalizeDecimal(a.clearedBalance || working),
      onlineActualBalance: normalizeDecimal(a.onlineActualBalance || working),
      currency: a.currency || getRegionCurrency(await ConfigurationService.getRegion()),
    };

    await Promise.all([
      cacheBalance(accountNumber, balance),
      writeBalanceToDb(accountNumber, balance),
    ]);

    return { ok: true, data: balance };
  }

  async invalidateBalance(accountNumber: string): Promise<void> {
    await invalidateCachedBalance(accountNumber);
  }

  async getStatement(
    accountNumber: string,
    fromDate: string,
    toDate: string
  ): Promise<CoreBankingResult<AccountStatement>> {
    const result = await irisReferenceService.getAccountStatement(accountNumber, {
      fromDate,
      toDate,
    });
    const region = await ConfigurationService.getRegion();
    const regionCurrency = getRegionCurrency(region);

    if (!result.ok) {
      const details = result.data?.error?.errorDetails?.[0];
      return {
        ok: false,
        error: details?.message || "Failed to fetch statement from IRIS",
      };
    }

    const body: any[] = Array.isArray(result.data?.body)
      ? result.data.body
      : result.data?.body?.transactions || [];

    const accountCurrency =
      (result.data?.header as any)?.data?.accountCurrency ||
      body.find((t) => t.currency)?.currency ||
      regionCurrency;

    const transactions: StatementTransaction[] = normalizeIrisStatementTransactions(body, accountCurrency);

    const last = transactions[transactions.length - 1];
    const headerData = (result.data?.header as any)?.data;
    const openingBalanceRaw = headerData?.openingBalance || headerData?.openingbal || "0";
    const openingBalance = parseFloat(String(openingBalanceRaw).replace(/,/g, ""));

    return {
      ok: true,
      data: {
        transactions,
        openingBalance: isNaN(openingBalance) ? undefined : openingBalance,
        closingBalance: last?.balance,
        currency: accountCurrency,
      },
    };
  }

  async getTransactionByReference(
    accountNumber: string,
    reference: string
  ): Promise<CoreBankingResult<StatementTransaction>> {
    // IRIS does not support a direct single-transaction-by-reference lookup.
    // Fetch the recent mini-statement (same 10-transaction list the user sees)
    // and scan for the matching reference.
    const result = await this.getTransactions(accountNumber);
    if (!result.ok) {
      return { ok: false, error: result.error || "Failed to fetch transactions from IRIS" };
    }

    const match = result.data?.transactions.find((tx) => tx.reference === reference);
    if (!match) {
      return { ok: false, error: "Transaction not found in IRIS" };
    }

    const parseDecimal = (value: string | undefined): number | undefined => {
      if (value === undefined || value === null) return undefined;
      const cleaned = String(value).replace(/,/g, "").trim();
      if (cleaned === "" || isNaN(Number(cleaned))) return undefined;
      return parseFloat(cleaned);
    };

    const debit = parseDecimal(match.debitAmount);
    const credit = parseDecimal(match.creditAmount);

    return {
      ok: true,
      data: {
        date: match.transactionDate,
        valueDate: match.valueDate,
        description: match.description,
        debit,
        credit,
        balance: parseDecimal(match.balance) ?? 0,
        reference: match.reference,
        narration: match.narrative,
      },
    };
  }

  async transferFunds(request: TransferRequest): Promise<TransferResult> {
    try {
      // IRIS transaction type mapping:
      // - FDH_BANK, SELF, FDH_WALLET → createFundsTransfer with "AC" (Account Transfer, intra-bank)
      // - EXTERNAL_BANK, EXTERNAL_WALLET → require createPaymentOrder with a pre-registered beneficiary (different endpoint)
      const externalTypes: TransferType[] = [TransferType.EXTERNAL_BANK, TransferType.EXTERNAL_WALLET];
      if (request.transferType && externalTypes.includes(request.transferType as TransferType)) {
        return {
          success: false,
          message: "External bank and wallet transfers for Mozambique are not yet supported.",
          errorCode: "UNSUPPORTED_TRANSFER_TYPE",
        };
      }

      const body: FundsTransferBody = {
        debitAccountNumber: request.fromAccount,
        debitCurrency: request.currency,
        debitAmount: request.amount,
        creditAccountNumber: request.toAccount,
        creditCurrency: request.currency,
        transactionType: "AC",
        paymentDetails: request.description,
      };

      const response = await irisOrderService.createFundsTransfer(body);

      const data = response.data;
      const header = data?.header;
      const responseBody = data?.body;
      const errorDetails = data?.error?.errorDetails;

      const isFailed =
        !response.ok ||
        header?.status === "failed" ||
        header?.transactionStatus === "Error" ||
        (Array.isArray(errorDetails) && errorDetails.length > 0);

      if (isFailed) {
        const dataError = data?.error;
        const overrideMessage = extractIrisOverrideMessage(data);
        const overrideCode = extractIrisOverrideCode(data);
        const message =
          extractIrisErrorMessage(dataError) ||
          overrideMessage ||
          formatT24Error(data).message ||
          "Transfer failed";
        const code =
          extractIrisErrorCode(dataError) ||
          (overrideMessage ? overrideCode : formatT24Error(data).code);
        return {
          success: false,
          message,
          errorCode: code,
          coreReference: responseBody?.id || header?.id,
        };
      }

      return {
        success: true,
        coreReference: responseBody?.id || header?.id,
        externalReference: responseBody?.uniqueIdentifier,
        message: "Transfer initiated successfully",
      };
    } catch (error: any) {
      const { message, code } = formatT24Error(error);
      return {
        success: false,
        message: message || (error instanceof Error ? error.message : "Unknown error"),
        errorCode: code || "TRANSFER_ERROR",
      };
    }
  }

  async getTransactions(
    accountNumber: string
  ): Promise<CoreBankingResult<{ transactions: NormalizedMiniStatementTxn[] }>> {
    const limit = await ConfigurationService.getMiniStatementLimit();
    const result = await irisReferenceService.getRecentTransactions(accountNumber, limit);

    if (!result.ok) {
      const error = result.data?.error;
      if (isIrisNoRecordsError(error)) {
        return { ok: true, data: { transactions: [] } };
      }
      return { ok: false, error: extractIrisErrorMessage(error) || "Failed to fetch transactions from IRIS" };
    }

    const body = result.data?.body;
    const rawList: any[] = Array.isArray(body) ? body : [];

    const accountCurrency =
      (result.data?.header as any)?.data?.accountCurrency ||
      rawList.find((t) => t.currency)?.currency ||
      getRegionCurrency(await ConfigurationService.getRegion());

    const sorted = rawList
      .filter((txn) => txn.transactionId || txn.bookingDate || txn.valueDate || txn.credit || txn.debit)
      .map((txn, i) => ({ txn, i }))
      .sort((a, b) => {
        const da = parseRawDateForSort(a.txn.bookingDate || a.txn.transactionDate || "");
        const db = parseRawDateForSort(b.txn.bookingDate || b.txn.transactionDate || "");
        return db !== da ? db - da : b.i - a.i;
      });

    const transactions: NormalizedMiniStatementTxn[] = sorted
      .slice(0, limit)
      .map(({ txn }) => {
        const debitAmount =
          txn.debitAmount !== undefined
            ? String(txn.debitAmount)
            : txn.debit !== undefined
            ? String(txn.debit)
            : undefined;
        const creditAmount =
          txn.creditAmount !== undefined
            ? String(txn.creditAmount)
            : txn.credit !== undefined
            ? String(txn.credit)
            : undefined;
        const amount =
          debitAmount || creditAmount || String(txn.amount || txn.transactionAmount || "0");

        return normalizeMiniStatementTransaction(
          {
            transactionId: txn.transactionId || txn.id || "",
            accountNumber,
            transactionDate: txn.bookingDate || txn.transactionDate || "",
            valueDate: txn.valueDate || txn.bookingDate || txn.transactionDate || "",
            amount,
            debitAmount,
            creditAmount,
            type:
              txn.type ||
              txn.transactionType ||
              txn.transactionTypeName ||
              (debitAmount ? "debit" : creditAmount ? "credit" : ""),
            description: txn.description || txn.narrative || txn.remittanceInformation || "",
            reference: txn.transactionReference || txn.reference || txn.transactionId || "",
            balance:
              txn.closingBalance || txn.balance || txn.ledgerBalance
                ? String(txn.closingBalance || txn.balance || txn.ledgerBalance)
                : undefined,
            currency: txn.currency || txn.accountCurrency || accountCurrency,
            status: txn.status || "",
            narrative: txn.narrative || txn.remittanceInformation || txn.description || "",
          },
          accountCurrency
        );
      });

    return { ok: true, data: { transactions } };
  }
}
