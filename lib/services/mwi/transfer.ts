/**
 * Malawi fund transfer implementation.
 *
 * All T24/ESB transfer logic lives here.  Nothing above mwi/ should import
 * this file directly — callers use CoreBankingService.transferFunds() instead.
 *
 * Uses the documented TransactionProcessor endpoint:
 *   POST /TransactionProcessor/api/v1.0.0/party/transfers
 *
 * Request body per T24 sample (see Sample T24 request.pdf):
 *   { header: {}, body: { transactionType, debitAccountNumber, debitAmount,
 *     debitCurrency, creditAccountNumber, creditReference, debitReference,
 *     description, externalReference1, commissionCode, commissionType } }
 */

import { TransferType } from "@prisma/client";
import { ESBClient } from "@/lib/services/shared/esb-client";
import { formatT24Error } from "@/lib/utils/t24-errors";
import type { TransferRequest, TransferResult } from "@/lib/services/core-banking";

const T24_DIRECT = (process.env.T24_DIRECT_URL || "http://172.25.136.154:9090").replace(/\/$/, "");
const client = new ESBClient({ baseUrl: T24_DIRECT });

function padReference(ref: string, maxLen: number = 15): string {
  return ref.slice(0, maxLen);
}

export async function mwiTransferFunds(request: TransferRequest): Promise<TransferResult> {
  try {
    const debitRef = padReference(request.reference || `TFR${Date.now()}`);
    const creditRef = padReference(`CR${debitRef.slice(-13)}`);

    const body: Record<string, unknown> = {
      transactionType: request.transactionType || "AC40",
      debitAccountNumber: request.fromAccount,
      debitAmount: Number(request.amount),
      debitCurrency: request.currency,
      debitReference: debitRef,
      creditAccountNumber: request.toAccount,
      creditReference: creditRef,
      description: request.description || "",
      externalReference1: request.reference || debitRef,
      commissionCode: request.commissionCode || "DEBIT PLUS CHARGES",
      commissionType: request.commissionType || "EDTFTFDH",
    };

    const payload = { header: {}, body };

    const esbResponse = await client.post<any>("/TransactionProcessor/api/v1.0.0/party/transfers", payload);

    if (!esbResponse.ok) {
      const { message, code } = formatT24Error(esbResponse);
      return { success: false, message, errorCode: code };
    }

    const json = esbResponse.data;

    if (
      json?.type === "BUSINESS" ||
      json?.errorDetails ||
      json?.header?.status === "failed" ||
      json?.header?.transactionStatus === "Error" ||
      json?.status === "failed" ||
      json?.status === "request failed" ||
      json?.response?.status === "failed" ||
      json?.response?.status === "request failed"
    ) {
      const { message, code } = formatT24Error(json);
      return {
        success: false,
        message,
        errorCode: code,
        coreReference: json?.header?.id || json?.id,
      };
    }

    return {
      success: true,
      coreReference: json?.header?.id || json?.id,
      externalReference: json?.header?.uniqueIdentifier,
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
