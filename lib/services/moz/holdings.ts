import { irisClient, irisBody } from "./client";
import type { IrisResponse } from "./client";

const HOLD = (path: string) => `/fdh-holdings-container/api/v1.0.0${path}`;

const qs = "?validate_only=false";

// ── Shared sub-types ──────────────────────────────────────────

export interface PartyRef {
  partyId: string;
  partyRole: "OWNER" | "BENEFICIAL_OWNER" | string;
}

export interface Settlement {
  payinAccount11?: string;
  payoutAccount11?: string;
}

export interface Commitment {
  Amount?: string;
  term?: string;
  revolving?: "YES" | "NO";
  /** YYYYMMDD */
  maturityDate?: string;
  extensions?: object;
}

export interface PrincipalInt {
  accrualRule?: "FIRST" | string;
  extensions?: object;
}

export interface OfficerRef {
  primaryOfficer?: string;
  extensions?: object;
}

// ── Input types ───────────────────────────────────────────────

export interface CreateCustomerBody {
  Mnemonic?: string;
  Sector?: string;
  shortName?: string;
  customerName?: string;
  /** Language code — "1" = English */
  language?: string;
  fullName?: string;
  Gender?: "MALE" | "FEMALE" | string;
  Title?: string;
  familyName?: string;
  extensions?: any[];
}

export interface CreateCurrentAccountBody {
  parties: PartyRef[];
  /** e.g. "CA.INDIVIDUAL" */
  productId: string;
  activityId?: string;
  /** e.g. "MZN" */
  currencyId: string;
  /** YYYYMMDD */
  effectiveDate?: string;
  branch?: string;
  extensions?: object;
  balance?: Array<{
    alternateIds?: Array<{ alternateIdType?: string; alternateId?: string }>;
    accountType?: string;
    accountName?: string;
    accountId?: string;
    anniversary?: string;
    customerReference?: string;
    extensions?: object;
  }>;
}

export interface TermDepositBody {
  parties: PartyRef[];
  /** e.g. "DAILY.INT.INDIV.FCY" */
  productId: string;
  currencyId: string;
  settlement: Settlement[];
  commitment: Commitment[];
  principalint: PrincipalInt[];
}

export interface LoanBody {
  parties: PartyRef[];
  /** e.g. "STAFF.CONSUMER" or "PERSONAL.CONSUMER.LOAN" */
  productId: string;
  currencyId: string;
  officers: OfficerRef[];
  settlement: Settlement[];
  commitment: Commitment[];
  principalint: PrincipalInt[];
}

// ── Service ───────────────────────────────────────────────────

export class IrisHoldingsService {
  /** 6.1 — Create a new T24 customer record (Unapproved, requires maker-checker) */
  createCustomer(body: CreateCustomerBody): Promise<IrisResponse> {
    return irisClient.irisPost(HOLD(`/party/customers/customers/${qs}`), irisBody(body));
  }

  /** 6.2 — Open a current (cheque) account — productId: "CA.INDIVIDUAL" */
  createCurrentAccount(body: CreateCurrentAccountBody): Promise<IrisResponse> {
    return irisClient.irisPost(HOLD(`/product/products/currentAccount/${qs}`), irisBody(body));
  }

  /**
   * 6.3 — Create an individual FCY term deposit — productId: "DAILY.INT.INDIV.FCY"
   * Returns arrangementId (AA...) with activityId DEPOSITS-NEW-ARRANGEMENT.
   */
  createTermDeposit(body: TermDepositBody): Promise<IrisResponse> {
    return irisClient.irisPost(HOLD(`/product/products/termDeposits/termDeposit/${qs}`), irisBody(body));
  }

  /**
   * 6.4 — Create a staff consumer loan — productId: "STAFF.CONSUMER"
   * Requires officers[].primaryOfficer and settlement accounts.
   */
  createStaffLoan(body: LoanBody): Promise<IrisResponse> {
    return irisClient.irisPost(HOLD(`/product/products/loans/staff/loan${qs}`), irisBody(body));
  }

  /**
   * 6.5 — Create a personal consumer loan — productId: "PERSONAL.CONSUMER.LOAN"
   * Requires officers[].primaryOfficer and settlement accounts.
   */
  createPersonalLoan(body: LoanBody): Promise<IrisResponse> {
    return irisClient.irisPost(HOLD(`/product/products/personalLoan/loan/${qs}`), irisBody(body));
  }

  /**
   * 6.6 — Simulate a staff loan (dry-run, returns simulationId — no booking)
   * Same body as createStaffLoan; productId: "STAFF.CONSUMER".
   */
  simulateStaffLoan(body: LoanBody): Promise<IrisResponse> {
    return irisClient.irisPost(HOLD(`/product/products/loans/staff/Loan/simulations/${qs}`), irisBody(body));
  }

  /**
   * 6.7 — Simulate a personal loan (dry-run, returns simulationId — no booking)
   * Same body as createPersonalLoan; productId: "PERSONAL.CONSUMER.LOAN".
   */
  simulatePersonalLoan(body: LoanBody): Promise<IrisResponse> {
    return irisClient.irisPost(HOLD(`/product/products/loans/personalLoan/simulations/${qs}`), irisBody(body));
  }

  /**
   * 6.8 — Create an individual LCY term deposit — productId: "DAILY.INT.INDIV.FCY"
   * Variant of createTermDeposit using the /termDeposits/ (no trailing resource) path.
   */
  createIndividualLcyTermDeposit(body: TermDepositBody): Promise<IrisResponse> {
    return irisClient.irisPost(HOLD(`/product/products/termDeposits/${qs}`), irisBody(body));
  }
}

export const irisHoldingsService = new IrisHoldingsService();
