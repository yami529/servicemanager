/**
 * Third-Party API Payload Normalizer
 *
 * Ensures backward compatibility during the migration from snake_case
 * to camelCase by accepting both formats and normalizing to camelCase.
 */

/**
 * Convert a snake_case string to camelCase.
 * Example: "phone_number" → "phoneNumber"
 */
function toCamelCase(str: string): string {
  return str.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
}

/**
 * Normalize an object's keys from snake_case to camelCase.
 * If a camelCase key already exists, it is preserved and takes precedence
 * over its snake_case equivalent.
 *
 * Example:
 *   { phone_number: "+265...", customerNumber: "C001" }
 *   → { phoneNumber: "+265...", customerNumber: "C001" }
 */
export function normalizeBodyToCamelCase<T extends Record<string, unknown>>(
  body: T
): Record<string, unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return body as Record<string, unknown>;
  }

  const normalized: Record<string, unknown> = {};
  const camelKeys = new Set<string>();

  // First pass: collect all camelCase keys
  for (const key of Object.keys(body)) {
    if (!key.includes("_")) {
      camelKeys.add(key);
    }
  }

  // Second pass: normalize
  for (const [key, value] of Object.entries(body)) {
    const camelKey = toCamelCase(key);

    // If this key is snake_case and a camelCase version already exists,
    // skip it (camelCase takes precedence)
    if (key !== camelKey && camelKeys.has(camelKey)) {
      continue;
    }

    // Recursively normalize nested objects (but not arrays or null)
    if (value && typeof value === "object" && !Array.isArray(value)) {
      normalized[camelKey] = normalizeBodyToCamelCase(value as Record<string, unknown>);
    } else {
      normalized[camelKey] = value;
    }
  }

  return normalized;
}

/**
 * Get a query parameter value, checking both camelCase and snake_case.
 * camelCase takes precedence.
 *
 * Example:
 *   getQueryParam(searchParams, "customerNumber")
 *   checks "customerNumber" first, then falls back to "customer_number"
 */
export function getQueryParam(
  searchParams: URLSearchParams,
  camelCaseKey: string
): string | null {
  const snakeCaseKey = camelCaseKey.replace(
    /[A-Z]/g,
    (letter) => `_${letter.toLowerCase()}`
  );
  return searchParams.get(camelCaseKey) ?? searchParams.get(snakeCaseKey);
}

/**
 * Convert an object's keys from camelCase (Prisma) to snake_case for responses
 * that still need to support legacy consumers. Use sparingly — prefer camelCase.
 *
 * Kept for reference; not used in the new camelCase-first approach.
 */
export function toSnakeCaseKeys<T extends Record<string, unknown>>(
  obj: T
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    const snakeKey = key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
    result[snakeKey] = value;
  }
  return result;
}
