import { AuditStatus } from '@/types/enums';
/**
 * Utility for formatting API responses for display
 */

export interface DisplayResponse {
  displayType: AuditStatus.SUCCESS | AuditStatus.FAILURE | 'INFO';
  title: string;
  message: string;
  transactionReference?: string | null;
  rawData?: any;
}

/**
 * Format API result for display to user
 */
export function formatForDisplay(apiResult: any, finalStep?: any): DisplayResponse {
  // Extract configured messages from workflow step config
  const configuredSuccessMsg = finalStep?.config?.successMessage as string | undefined;
  const configuredFailureMsg = finalStep?.config?.failureMessage as string | undefined;

  // Check if this is a POST_TRANSACTION response
  if (apiResult && typeof apiResult === 'object') {
    const transactionSuccess = apiResult.success === true;
    const transaction = apiResult.transaction;
    const result = apiResult.result || {};

    if (transactionSuccess) {
      return {
        displayType: AuditStatus.SUCCESS,
        title: 'Transaction Successful',
        // Priority: configured message > API response > default
        message: configuredSuccessMsg || result.message || apiResult.message || 'Your transaction was completed successfully',
        transactionReference: transaction?.ourTransactionId || transaction?.id || result.transactionId || 'N/A',
        rawData: apiResult // Include raw data for debugging
      };
    } else {
      return {
        displayType: AuditStatus.FAILURE,
        title: 'Transaction Failed',
        // Priority: configured message > API error > default
        message: configuredFailureMsg || apiResult.error || result.error || apiResult.message || 'Transaction could not be completed. Please try again.',
        transactionReference: transaction?.ourTransactionId || transaction?.id || null,
        rawData: apiResult // Include raw data for debugging
      };
    }
  }

  // Fallback for unknown format
  return {
    displayType: AuditStatus.FAILURE,
    title: 'Transaction Status Unknown',
    message: configuredFailureMsg || 'Unable to determine transaction status. Please contact support.',
    transactionReference: null,
    rawData: apiResult
  };
}

// Response parsing + mapping (parseRawResponse, applyResponseMapping,
// extractErrorMessage) has moved to `@/lib/services/response-normalization`
// so it can be shared beyond workflow/biller code (e.g. the ISP/Provider
// module). This file keeps only the workflow-specific display formatting.
