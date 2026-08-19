import type { ProviderPrefix } from "@prisma/client";

export interface PrefixValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Validate a phone number against a provider's allowed prefixes.
 *
 * Normalization:
 * - Strips leading '+'.
 * - Strips a single leading country-code digit group if the number is longer
 *   than 10 digits (e.g. +265888123456 or 265888123456 becomes 888123456).
 *
 * Then checks that the normalized number starts with at least one active prefix
 * and that its length is within the prefix's min/max bounds if configured.
 */
export function validatePhoneAgainstPrefixes(
  msisdn: string,
  prefixes: ProviderPrefix[]
): PrefixValidationResult {
  if (!msisdn || typeof msisdn !== "string") {
    return { valid: false, error: "Phone number is required" };
  }

  const activePrefixes = (prefixes || []).filter((p) => p.isActive !== false);
  if (activePrefixes.length === 0) {
    return { valid: true };
  }

  let normalized = msisdn.trim().replace(/^\+/, "");

  // If the number looks like it includes a country code (more than 10 digits),
  // strip the country-code prefix. We assume the remaining national number is
  // what the provider prefixes describe.
  if (normalized.length > 10) {
    // Try stripping one to three leading digits and see if the rest matches any
    // configured prefix. If not, fall back to the original normalized number.
    for (let ccLen = 1; ccLen <= 3; ccLen++) {
      const candidate = normalized.slice(ccLen);
      if (matchesAnyPrefix(candidate, activePrefixes)) {
        normalized = candidate;
        break;
      }
    }
  }

  const matchedPrefix = activePrefixes.find((p) => {
    if (!normalized.startsWith(p.prefix)) return false;
    if (p.minLength != null && normalized.length < p.minLength) return false;
    if (p.maxLength != null && normalized.length > p.maxLength) return false;
    return true;
  });

  if (!matchedPrefix) {
    const prefixList = activePrefixes.map((p) => p.prefix).join(", ");
    return {
      valid: false,
      error: `Phone number does not match allowed prefixes for this provider (${prefixList})`,
    };
  }

  return { valid: true };
}

function matchesAnyPrefix(msisdn: string, prefixes: ProviderPrefix[]): boolean {
  return prefixes.some((p) => msisdn.startsWith(p.prefix));
}
