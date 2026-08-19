/**
 * Parse and validate a positive numeric amount.
 * Throws a plain Error (caller decides how to surface it) if invalid.
 */
export function validateAmount(value: string | number, fieldName = "amount"): number {
  const parsed = parseFloat(String(value));
  if (isNaN(parsed) || parsed <= 0) {
    throw new Error(`${fieldName} must be a positive number`);
  }
  return parsed;
}
