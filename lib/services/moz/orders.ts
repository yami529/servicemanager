import { irisClient, irisBody } from "./client";
import type { IrisResponse } from "./client";

const ORDER = (path: string) =>
  `/fdh-order-container/api/v1.0.0/order${path}`;

const qs = "?validate_only=false";

// ── Input types ───────────────────────────────────────────────

export interface FundsTransferBody {
  debitAccountNumber: string;
  debitCurrency: string;
  debitAmount: string;
  creditAccountNumber: string;
  creditAmount?: string;
  creditCurrency?: string;
  transactionType?: string;
  /** YYYYMMDD — must match T24 business date in test env (20260310) */
  debitValueDate?: string;
  creditValueDate?: string;
  paymentDetails?: string;
  extensions?: any[];
}

export interface BeneficiaryBody {
  customerId: string;
  transactionType?: string;
  /** Required for createPaymentOrder — account linked to this beneficiary */
  beneficiaryAccountId?: string;
  beneficiaryBIC?: string;
  shortName?: string;
  bankName?: string;
  paymentCurrencyId?: string;
  paymentCountry?: string;
  extensions?: any[];
}

export interface UpdateBeneficiaryBody extends Partial<Omit<BeneficiaryBody, "customerId">> {
  customerId?: string;
}

export interface CardIssueBody {
  accountIds?: string[];
  cardNames?: Array<{ cardName: string }>;
  cardStatus?: string;
  currencyId?: string;
  issueDate?: string;
  expiryDate?: string;
  customerId?: string;
  cardDisplayNumber?: string;
  extensions?: any[];
}

export interface ChequeIssueBody {
  chequeStatus?: string;
  issueDate?: string;
  numberIssued?: string;
  stockRegister?: string;
  seriesId?: string;
  chequeNumberStart?: string;
  currencyId?: string;
  extensions?: any[];
}

export interface BulkMasterPaymentBody {
  displayName?: string;
  bulkTypeId?: string;
  creditOrDebitPayment?: string;
  singleOrmultiplePayments?: string;
  transferMode?: string;
  processingDate?: string;
  paymentValueDate?: string;
  accountId?: string;
  currencyId?: string;
  extensions?: any[];
}

export interface UpdateBulkMasterPaymentBody extends Partial<BulkMasterPaymentBody> {
  /** e.g. "READY" to move bulk batch to processing */
  status?: string;
}

export interface DebitCollectionOrderBody {
  orderInitiationType?: string;
  collectionProduct?: string;
  CreditAccountNumber?: string;
  creditAccountCurrency?: string;
  paymentCurrency?: string;
  paymentAmount?: string;
  requestedCollectionDate?: string;
  debitAccountNumber?: string;
  chargeBearer?: string;
  extensions?: any[];
}

export interface CancelPaymentOrderBody {
  internalStatus?: string;
  cancellationReason?: string;
  remarks?: string;
  initiator?: string;
  extensions?: any[];
}

export interface CancelCollectionOrderBody {
  currentState?: string;
  cancellationReason?: string;
  remark?: string;
  initiator?: string;
  extensions?: any[];
}

// ── Service ───────────────────────────────────────────────────

export class IrisOrderService {
  /** 4.1 — Interbank / intra-bank funds transfer (Live immediately) */
  createFundsTransfer(body: FundsTransferBody): Promise<IrisResponse> {
    return irisClient.irisPost(ORDER(`/payments/fundsTransfer${qs}`), irisBody(body));
  }

  /** 4.6 — Issue a cheque book to an account */
  createChequeIssue(chequeIssueId: string, body: ChequeIssueBody): Promise<IrisResponse> {
    return irisClient.irisPost(ORDER(`/payments/chequeIssues/${chequeIssueId}${qs}`), irisBody(body));
  }

  /** 4.7 — Upload / create a bulk payment master record */
  uploadBulkMasterPayment(body: BulkMasterPaymentBody): Promise<IrisResponse> {
    return irisClient.irisPost(ORDER(`/payments/fundsTransfer/master/uploads${qs}`), irisBody(body));
  }

  /** 4.12 — Update bulk master status (e.g. CREATED → READY for processing) */
  updateBulkMasterPayment(id: string, body: UpdateBulkMasterPaymentBody): Promise<IrisResponse> {
    return irisClient.irisPut(ORDER(`/fundsTransfer/master/uploads/update/${id}${qs}`), irisBody(body));
  }

  /** 4.9 — Create a new beneficiary (add beneficiaryAccountId to use with payment orders) */
  createBeneficiary(body: BeneficiaryBody): Promise<IrisResponse> {
    return irisClient.irisPost(ORDER(`/beneficiaries/details/beneficiary${qs}`), irisBody(body));
  }

  /** 4.16 — Update existing beneficiary details */
  updateBeneficiary(beneficiaryId: string, body: UpdateBeneficiaryBody): Promise<IrisResponse> {
    return irisClient.irisPut(ORDER(`/beneficiaries/beneficiary/update/${beneficiaryId}${qs}`), irisBody(body));
  }

  /** 4.15 — Reverse (delete) a beneficiary record */
  deleteBeneficiary(beneficiaryId: string): Promise<IrisResponse> {
    return irisClient.irisDelete(
      ORDER(`/beneficiary/${beneficiaryId}`),
      { header: { audit: { versionNumber: "" } } }
    );
  }

  /** 4.10 — Issue a new card linked to an account */
  createCardIssue(cardIssueId: string, body: CardIssueBody): Promise<IrisResponse> {
    return irisClient.irisPost(ORDER(`/accounts/cards/${cardIssueId}${qs}`), irisBody(body));
  }

  /** 4.13 — Initiate a direct debit collection order (goes Live) */
  initiateDebitCollectionOrder(id: string, body: DebitCollectionOrderBody): Promise<IrisResponse> {
    return irisClient.irisPost(ORDER(`/collections/collection/order/${id}${qs}`), irisBody(body));
  }

  /** 4.14 — Update a debit collection order (requires AwaitingAck or similar state) */
  updateDebitCollectionOrder(
    accountId: string,
    body: Partial<DebitCollectionOrderBody> & { currentState?: string }
  ): Promise<IrisResponse> {
    return irisClient.irisPut(ORDER(`/collections/collection/update/${accountId}${qs}`), irisBody(body));
  }

  /** 4.5 — Cancel a debit collection order */
  cancelDebitCollectionOrder(
    collectionOrderId: string,
    body: CancelCollectionOrderBody
  ): Promise<IrisResponse> {
    return irisClient.irisPut(
      ORDER(`/payments/collections/cancel/${collectionOrderId}${qs}`),
      irisBody(body)
    );
  }

  /** 4.4 — Cancel a payment order */
  cancelPaymentOrder(id: string, body: CancelPaymentOrderBody): Promise<IrisResponse> {
    return irisClient.irisPut(ORDER(`/payments/paymentOrder/cancel/${id}${qs}`), irisBody(body));
  }
}

export const irisOrderService = new IrisOrderService();
