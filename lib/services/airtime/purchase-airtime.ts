import { workflowExecutor, ExecutionContext } from "@/lib/services/workflow/workflow-executor";
import { validatePhoneAgainstPrefixes } from "@/lib/services/isp/provider-prefix-validation";
import { prisma } from "@/lib/db/prisma";

export interface PurchaseAirtimeInput {
  providerId: string;
  msisdn: string;
  amount: number | string;
  sourceAccountNumber: string;
  bundleId?: string | null;
}

export interface PurchaseAirtimeResult {
  success: boolean;
  message: string;
  transactionId?: string;
  reference?: string;
  status: string;
  transaction?: any;
}

/**
 * Purchase airtime for a specific provider.
 *
 * This is the shared implementation used by the GraphQL resolver and any other
 * caller (REST endpoints, scheduled jobs, etc.). It validates the provider,
 * checks the phone number against the provider's allowed prefixes, and executes
 * the airtime transaction through the workflow executor.
 */
export async function purchaseAirtime(
  input: PurchaseAirtimeInput,
  context: ExecutionContext
): Promise<PurchaseAirtimeResult> {
  const { providerId, msisdn, amount, sourceAccountNumber, bundleId } = input;

  if (!providerId) {
    return {
      success: false,
      message: "Provider is required",
      status: "FAILED",
    };
  }

  const provider = await prisma.provider.findUnique({
    where: { id: providerId },
    include: { biller: true, prefixes: true },
  });

  if (!provider || !provider.isActive) {
    return {
      success: false,
      message: "Provider not found or inactive",
      status: "FAILED",
    };
  }

  if (!provider.hasAirtimeApi) {
    return {
      success: false,
      message: "Provider does not support airtime top-ups",
      status: "FAILED",
    };
  }

  const prefixValidation = validatePhoneAgainstPrefixes(msisdn, provider.prefixes);
  if (!prefixValidation.valid) {
    return {
      success: false,
      message: prefixValidation.error || "Phone number is not valid for this provider",
      status: "FAILED",
    };
  }

  if (!provider.biller || !provider.postEndpointId) {
    return {
      success: false,
      message: "Airtime endpoint not configured for this provider",
      status: "FAILED",
    };
  }

  const result = await workflowExecutor.handleAirtimeTransaction(
    provider.id,
    provider.biller.slug,
    provider.postEndpointId,
    {
      amount: amount.toString(),
      debitAccount: sourceAccountNumber,
      phoneNumber: msisdn,
      bundleId,
    },
    context
  );

  if (!result.success) {
    return {
      success: false,
      message: result.error || "Failed to purchase airtime",
      status: "FAILED",
    };
  }

  const output = result.output;

  return {
    success: true,
    message: "Airtime purchase successful",
    transactionId: output.transactionId,
    reference: output.externalReference || output.transactionId,
    status: "COMPLETED",
    transaction: output.billerTransaction,
  };
}
