/**
 * Generate a unique transaction reference
 * Format: TXN{timestamp}{random}
 * Example: TXNL7K3MNP8A2BCD
 */
export function generateTransactionReference(): string {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 10).toUpperCase();
  return `TXN${timestamp}${random}`;
}

/**
 * Generate a date-based reference with a custom prefix.
 * Format: {PREFIX}-YYYYMMDD-{RANDOM5}
 * Example: CW-20260312-AB3XZ
 */
export function generatePrefixedReference(prefix: string): string {
  const d = new Date();
  const datePart = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const random = Math.random().toString(36).substring(2, 7).toUpperCase();
  return `${prefix}-${datePart}-${random}`;
}
