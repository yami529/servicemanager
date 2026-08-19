/**
 * Core Banking abstraction layer.
 *
 * Defines the standard response shapes that all regions normalise to, and a
 * factory that returns the active region's implementation.  Application code
 * imports from here and never touches raw T24 or IRIS response structures.
 *
 * Malawi     → MalawiCoreBankingService  (lib/services/mwi/core-banking.ts)
 * Mozambique → MozCoreBankingService     (lib/services/moz/core-banking.ts)
 */

import { ConfigurationService } from "@/lib/services/configuration-service";
import type { NormalizedMiniStatementTxn } from "@/lib/services/mini-statement-normalizer";

// ── Standard shapes ──────────────────────────────────────────────────────────

export interface CustomerInfo {
  firstName: string;
  lastName: string;
  phoneNumber: string;     // E.164
  email: string;
  dateOfBirth: string;
  street: string;
  town: string;
  maritalStatus: string;
  employmentStatus: string;
  customerType?: string;
}

export interface CustomerAccount {
  accountId: string;
  customerId?: string;
  category?: string;
  currency?: string;
  title?: string;
}

export interface CustomerAccountPage {
  accounts: CustomerAccount[];
  hasMore: boolean;
  nextPageToken?: string;
  totalSize: number;
}

export interface AccountDetails {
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
  customer?: CustomerInfo & { id: number };
}

export interface AccountBalance {
  workingBalance: string;
  availableBalance: string;
  clearedBalance: string;
  onlineActualBalance: string;
  currency: string;
}

export interface StatementTransaction {
  date: string;
  valueDate: string;
  description: string;
  debit?: number;
  credit?: number;
  balance: number;
  reference: string;
  narration?: string;
}

export interface AccountStatement {
  transactions: StatementTransaction[];
  openingBalance?: number;
  closingBalance?: number;
  currency: string;
}

export interface TransferRequest {
  fromAccount: string;
  toAccount: string;
  amount: string;
  currency: string;
  reference: string;
  description: string;
  transferType?: string;
  /** T24 transaction type (e.g. "AC", "ACN2"). Falls back to "AC". */
  transactionType?: string;
  /** T24 commission type (e.g. "NCHECOMM", "AC"). Falls back to "AC". */
  commissionType?: string;
  /** T24 commission code. Falls back to "DEBIT PLUS CHARGES". */
  commissionCode?: string;
}

export interface TransferResult {
  success: boolean;
  /** Region-agnostic transaction reference returned by core banking. */
  coreReference?: string;
  externalReference?: string;
  message: string;
  errorCode?: string;
}

export interface CoreBankingResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

// Re-export so callers can type mini-statement transactions without knowing their origin.
export type { NormalizedMiniStatementTxn };

// ── Interface ────────────────────────────────────────────────────────────────

export interface CoreBankingService {
  /** Validate a customer number and return their linked accounts. */
  getCustomerAccounts(
    customerId: string,
    pageToken?: string
  ): Promise<CoreBankingResult<CustomerAccountPage>>;

  /** Full details for an account or customer number. */
  getFormattedDetails(id: string): Promise<CoreBankingResult<AccountDetails>>;

  /** Current balance for an account. */
  getBalance(accountNumber: string): Promise<CoreBankingResult<AccountBalance>>;

  /** Invalidate any cached balance for an account (call before re-fetching). */
  invalidateBalance(accountNumber: string): Promise<void>;

  /** Full date-range statement for an account. Dates are YYYY-MM-DD. */
  getStatement(
    accountNumber: string,
    fromDate: string,
    toDate: string
  ): Promise<CoreBankingResult<AccountStatement>>;

  /** Recent transactions (mini-statement) for an account. */
  getTransactions(
    accountNumber: string
  ): Promise<CoreBankingResult<{ transactions: NormalizedMiniStatementTxn[] }>>;

  /**
   * Look up a single transaction by reference directly from core banking.
   * Used as a fallback when the transaction is missing from our local table.
   */
  getTransactionByReference(
    accountNumber: string,
    reference: string
  ): Promise<CoreBankingResult<StatementTransaction>>;

  /** Initiate a fund transfer between two accounts. */
  transferFunds(request: TransferRequest): Promise<TransferResult>;
}

// ── Factory ──────────────────────────────────────────────────────────────────

export async function getActiveCoreService(): Promise<CoreBankingService> {
  const region = await ConfigurationService.getRegion();
  if (region === "mozambique") {
    const { MozCoreBankingService } = await import("@/lib/services/moz/core-banking");
    return new MozCoreBankingService();
  }
  const { MalawiCoreBankingService } = await import("@/lib/services/mwi/core-banking");
  return new MalawiCoreBankingService();
}
