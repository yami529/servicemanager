export { irisClient, irisBody } from "./client";
export type { IrisResponse, IrisEnvelope, IrisHeader, IrisError } from "./client";

export { irisReferenceService, IrisReferenceService } from "./reference";
export type { StatementOptions, StandingOrdersOptions } from "./reference";

export { irisOrderService, IrisOrderService } from "./orders";
export type {
  FundsTransferBody,
  BeneficiaryBody,
  UpdateBeneficiaryBody,
  CardIssueBody,
  ChequeIssueBody,
  BulkMasterPaymentBody,
  UpdateBulkMasterPaymentBody,
  DebitCollectionOrderBody,
  CancelPaymentOrderBody,
  CancelCollectionOrderBody,
} from "./orders";

export { irisHoldingsService, IrisHoldingsService } from "./holdings";
export type {
  PartyRef,
  Settlement,
  Commitment,
  PrincipalInt,
  OfficerRef,
  CreateCustomerBody,
  CreateCurrentAccountBody,
  TermDepositBody,
  LoanBody,
} from "./holdings";
