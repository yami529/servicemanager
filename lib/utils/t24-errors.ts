/**
 * Utility to parse complex T24 error responses into human-readable messages.
 * Consolidates logic found in T24Service and Transactions resolver.
 */

const T24_USER_ERROR_MAP: Record<string, string> = {
  'INSUFFICIENT_FUNDS': 'Insufficient funds in the source account',
  'ACCOUNT_BLOCKED': 'The account is blocked. Please contact support',
  'DAILY_LIMIT_EXCEEDED': 'Daily transaction limit exceeded',
  'INVALID_ACCOUNT': 'Invalid destination account number',
  'ACCOUNT_NOT_FOUND': 'Destination account not found',
  'INVALID_AMOUNT': 'Invalid transaction amount',
  'T24_API_ERROR': 'Banking system is temporarily unavailable',
  'T24_ERROR': 'Banking system error occurred',
  'DUPLICATE_REFERENCE': 'This transaction has already been processed',
  'INVALID_CURRENCY': 'Invalid currency code',
  'SYSTEM_ERROR': 'System error. Please try again later',
  'RECORD.NOT.FOUND': 'Account or record not found in banking system',
  'INSUFFICIENT.FUNDS': 'Insufficient funds in your account',
  'ACCOUNT.INACTIVE': 'The account is inactive',
  'NO.AUTH.TO.POST': 'No authorization to post to this account',
  'OFFLINE': 'Banking system is currently offline. Please try again later.',
  'E-136286': 'This payment is not properly configured. Please contact support.',
};

/**
 * Returns a human-friendly error message and a standard code.
 */
export function formatT24Error(error: any): { message: string, code: string } {
  if (!error) return { message: "Unknown T24 error", code: "UNKNOWN_ERROR" };

  // Handle ESBResponse with isOffline flag
  if (error && typeof error === 'object' && 'isOffline' in error && error.isOffline) {
    return {
      message: T24_USER_ERROR_MAP['OFFLINE'],
      code: 'OFFLINE'
    };
  }

  // Handle XML-wrapped HTML 404/500 errors (common from ESB when backends are down)
  if (error && typeof error === 'object' && 'raw' in error && typeof error.raw === 'string') {
    if (error.raw.includes('xmlns=') || error.raw.includes('<html>') || error.status === 404) {
      return {
        message: 'The banking system is currently not available. Please try again later.',
        code: 'SYSTEM_OFFLINE'
      };
    }
  }

  // If it's a string, try mapping it or return as is
  if (typeof error === "string") {
    return { 
      message: T24_USER_ERROR_MAP[error] || error, 
      code: error 
    };
  }

  // Handle Response objects (from fetch)
  if (error instanceof Response) {
    return { 
      message: "Banking system returned an error", 
      code: `HTTP_${error.status}` 
    };
  }

  // Handle ESBResponse objects (have .data with parsed JSON from T24)
  if (error && 'ok' in error && 'raw' in error && error.data && typeof error.data === 'object') {
    const nested = formatT24Error(error.data);
    // Only use nested result if it produced a meaningful message
    if (nested.code !== 'T24_API_ERROR') {
      return nested;
    }
  }

  // Handle nested response structure: { response: { status: "...", message: "..." } }
  if (error && error.response && typeof error.response === 'object') {
    const nested = formatT24Error(error.response);
    if (nested.code !== 'T24_API_ERROR' || nested.message !== "A banking system error occurred. Please try again.") {
      return nested;
    }
  }

  // Handle nested T24 logic errors (common in response JSON)
  const errorCode = error.errorCode || error.code || (error.errorDetails?.[0]?.code);
  const rawMessageVal = error.message || error.description || error.error || (error.errorDetails?.[0]?.message);
  const rawMessage = (typeof rawMessageVal === 'object' && rawMessageVal !== null) ? JSON.stringify(rawMessageVal) : rawMessageVal;

  if (errorCode && T24_USER_ERROR_MAP[errorCode]) {
    return { message: T24_USER_ERROR_MAP[errorCode], code: errorCode };
  }

  if (rawMessage) {
    // Check message content for known patterns
    for (const [pattern, friendly] of Object.entries(T24_USER_ERROR_MAP)) {
      if (rawMessage.toString().includes(pattern)) {
        return { message: friendly, code: pattern };
      }
    }

    // Clean up generic T24 prefixes if returning raw message
    const cleanMessage = rawMessage.toString()
      .replace(/^T24 Error: /, "")
      .replace(/^[A-Z]+\.[A-Z]+\.[A-Z]+ - /, "");

    return { message: cleanMessage, code: errorCode || "T24_ERROR" };
  }

  return { 
    message: "A banking system error occurred. Please try again.", 
    code: errorCode || "T24_API_ERROR" 
  };
}
