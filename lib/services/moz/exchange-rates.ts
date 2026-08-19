/**
 * IRIS exchange-rates response parser (Mozambique)
 *
 * Endpoint: /fdh-reference-container/api/v1.0.0/reference/exchangeRates/exchangeRates/
 *
 * The IRIS layer flattens the underlying T24 "Currency Exchange Rates"
 * enquiry into a lossy shape: each currency arrives as a triplet of rows -
 * a code row, a title row, and a rates row whose three columns land under
 * arbitrary keys (midRate / currency / HEADER) with TWO space-separated
 * numbers per field (T24 currency markets: market 1 = normal rates,
 * market 2 = small/cash notes). Observed live response:
 *
 *   { "currency": "USD" }
 *   { "currency": "Currency Exchange Rates" }
 *   { "midRate": "65 3.95", "currency": "64.225 3.925", "HEADER": "63.45 3.9" }
 *
 * The middle field is the mid rate (verified: values are mid-centered,
 * e.g. USD 64.225 +/- 0.775, CNH 7.35395 +/- 0.00075). The outer two are
 * buy/sell, but their ORDER is not consistent across currencies in the
 * test data - so buying/selling are assigned by value: a bank always buys
 * foreign currency at the lower rate and sells at the higher one.
 *
 * The base currency (MZN) has no rates row and is skipped.
 */

export interface ParsedExchangeRate {
  currency: string;
  buying: number;
  selling: number;
  mid: number;
  smallNoteBuying: number;
  smallNoteSelling: number;
}

const CURRENCY_NAMES: Record<string, string> = {
  CNH: "Chinese Yuan (Offshore)",
  CNY: "Chinese Yuan",
  EUR: "Euro",
  GBP: "British Pound",
  KES: "Kenyan Shilling",
  MWK: "Malawi Kwacha",
  MZN: "Mozambican Metical",
  USD: "United States Dollar",
  XOF: "West African CFA Franc",
  ZAR: "South African Rand",
};

export function currencyDisplayName(code: string): string {
  return CURRENCY_NAMES[code.toUpperCase()] || code.toUpperCase();
}

export function parseIrisExchangeRates(body: unknown): ParsedExchangeRate[] {
  if (!Array.isArray(body)) return [];

  const results: ParsedExchangeRate[] = [];
  let currentCurrency: string | null = null;

  for (const row of body) {
    if (!row || typeof row !== "object") continue;
    const values = Object.values(row).filter(
      (v): v is string => typeof v === "string"
    );

    // Currency marker row: a lone 3-letter code under "currency"
    const code = typeof (row as any).currency === "string" ? (row as any).currency.trim() : "";
    if (/^[A-Z]{3}$/.test(code) && values.length === 1) {
      currentCurrency = code;
      continue;
    }

    // Rates row: three fields, each holding 1-2 space-separated numbers.
    // Field order follows the response's key order: [outer, mid, outer].
    const pairs = values.map((v) =>
      v.trim().split(/\s+/).map((n) => Number(n))
    );
    const isRatesRow =
      currentCurrency !== null &&
      pairs.length === 3 &&
      pairs.every(
        (p) => p.length >= 1 && p.length <= 2 && p.every((n) => Number.isFinite(n))
      );

    if (!isRatesRow) continue; // title rows ("Currency Exchange Rates") land here

    const normal = pairs.map((p) => p[0]);
    // Market 2 (small notes) falls back to the normal rate when the
    // response only carries one number (ZAR shows identical pairs).
    const smallNote = pairs.map((p) => p[1] ?? p[0]);

    results.push({
      currency: currentCurrency!,
      buying: Math.min(normal[0], normal[2]),
      selling: Math.max(normal[0], normal[2]),
      mid: normal[1],
      smallNoteBuying: Math.min(smallNote[0], smallNote[2]),
      smallNoteSelling: Math.max(smallNote[0], smallNote[2]),
    });
    currentCurrency = null;
  }

  return results;
}
