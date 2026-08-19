import { irisClient } from "./client";
import type { IrisResponse } from "./client";

const REF = (path: string) =>
  `/fdh-reference-container/api/v1.0.0/reference${path}`;

export interface StatementOptions {
  fromDate?: string;
  toDate?: string;
  transactionReference?: string;
  period?: string;
}

export interface StandingOrdersOptions {
  debitCustomerId?: string;
  standingOrderId?: string;
  orderingCustomerId?: string;
}

export class IrisReferenceService {
  /** 5.1 — Account details including holder name, category, status */
  getAccountDetails(accountId: string): Promise<IrisResponse> {
    return irisClient.irisGet(REF(`/accounts/accountDetails/${accountId}`));
  }

  /** 5.4 — Full account statement with optional date range or single-transaction reference */
  getAccountStatement(accountId: string, opts?: StatementOptions): Promise<IrisResponse> {
    const fromDate = opts?.fromDate || "";
    const toDate = opts?.toDate || "";
    const params = new URLSearchParams();
    if (opts?.transactionReference) {
      params.set("transactionReference", opts.transactionReference);
    }
    const qs = params.toString();
    return irisClient.irisGet(REF(`/account/statement/${accountId}/${fromDate}/${toDate}${qs ? `?${qs}` : ""}`));
  }

  /** 5.5 — N most recent transactions on an account */
  getRecentTransactions(accountId: string, noOfEntries: number = 5): Promise<IrisResponse> {
    return irisClient.irisGet(REF(`/accounts/transactions/${accountId}/${noOfEntries}`));
  }

  /** Currency exchange rates (T24 "Currency Exchange Rates" enquiry) —
   * parse with parseIrisExchangeRates() from ./exchange-rates */
  getExchangeRates(): Promise<IrisResponse> {
    return irisClient.irisGet(REF(`/exchangeRates/exchangeRates/`));
  }

  /** 5.6 — All loans for a customer */
  getCustomerLoans(customerId: string): Promise<IrisResponse> {
    return irisClient.irisGet(REF(`/customers/loans/loan/${customerId}`));
  }

  /** 5.7 — Loan arrangement holdings for a customer */
  getCustomerLoanArrangements(customerId: string): Promise<IrisResponse> {
    return irisClient.irisGet(REF(`/customers/arrangements/${customerId}`));
  }

  /** 5.8 — Single standing order lookup by account */
  getStandingOrder(accountId: string): Promise<IrisResponse> {
    return irisClient.irisGet(REF(`/payments/standingOrder/${accountId}`));
  }

  /** 5.9 — All standing orders for an account */
  getStandingOrders(accountId: string, opts?: StandingOrdersOptions): Promise<IrisResponse> {
    const params = new URLSearchParams();
    if (opts?.debitCustomerId) params.set("debitCustomerId", opts.debitCustomerId);
    if (opts?.standingOrderId) params.set("standingOrderId", opts.standingOrderId);
    if (opts?.orderingCustomerId) params.set("orderingCustomerId", opts.orderingCustomerId);
    const qs = params.toString();
    return irisClient.irisGet(REF(`/payments/standingOrders/${accountId}${qs ? `?${qs}` : ""}`));
  }

  /** 5.10 — Card issue details for an account */
  getCardDetails(accountId: string): Promise<IrisResponse> {
    return irisClient.irisGet(REF(`/cards/details/${accountId}`));
  }

  /** 5.11 — Customer detail via arrangement ID (AA...) */
  getCustomerDetailByArrangement(arrangementId: string): Promise<IrisResponse> {
    return irisClient.irisGet(REF(`/customers/details/${arrangementId}`));
  }

  /** 5.12 — Today's working balance for an account */
  getAccountBalance(accountId: string): Promise<IrisResponse> {
    return irisClient.irisGet(REF(`/accounts/account/balance/${accountId}`));
  }

  /** 5.13 — Customer signature / image records by account */
  getCustomerSignature(accountId: string): Promise<IrisResponse> {
    return irisClient.irisGet(REF(`/customers/images/Details/${accountId}`));
  }

  /** 5.14 — Full customer profile by customer ID (preferred over 5.2) */
  getCustomerDetails(customerId: string): Promise<IrisResponse> {
    return irisClient.irisGet(REF(`/customers/customers/details/${customerId}`));
  }

  /** — All accounts linked to a customer, with live balances */
  getCustomerAccounts(customerId: string): Promise<IrisResponse> {
    return irisClient.irisGet(REF(`/customers/accounts/${customerId}`));
  }

  /** 5.15 — All beneficiaries registered under a customer */
  getBeneficiaryDetails(customerId: string): Promise<IrisResponse> {
    return irisClient.irisGet(REF(`/customers/beneficiary/details/${customerId}`));
  }

  /** 5.16 — Debit collection orders for an account */
  getDebitCollections(accountId: string): Promise<IrisResponse> {
    return irisClient.irisGet(REF(`/collections/collection/${accountId}`));
  }

  /** 5.17 — Loan repayment history for an arrangement */
  getLoanHistory(arrangementId: string): Promise<IrisResponse> {
    return irisClient.irisGet(REF(`/customers/loans/activity/${arrangementId}`));
  }

  /** 5.3 — Payment order status (requires a live PO reference) */
  getPaymentOrderStatus(paymentOrderId: string, paymentSystemId?: string): Promise<IrisResponse> {
    const qs = paymentSystemId ? `?paymentSystemId=${paymentSystemId}` : "";
    return irisClient.irisGet(REF(`/paymentOrders/status/${paymentOrderId}${qs}`));
  }
}

export const irisReferenceService = new IrisReferenceService();
