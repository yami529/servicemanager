export interface ParseResult {
  toUpdate: { key: string; value: string }[];
  unknownKeys: string[];
  skippedEmpty: number;
}

/**
 * Converts parsed XLSX rows (from XLSX.utils.sheet_to_json) into a structured
 * import result. Validates keys against the known English dictionary.
 *
 * @param rows    - Array of row objects from sheet_to_json (header row already skipped)
 * @param locale  - Target locale code (must match the column header in the XLSX)
 * @param allKeys - Flat map of all known English keys (used for validation)
 */
export function parseTranslationXlsx(
  rows: Record<string, string>[],
  locale: string,
  allKeys: Record<string, string>
): ParseResult {
  const toUpdate: { key: string; value: string }[] = [];
  const unknownKeys: string[] = [];
  let skippedEmpty = 0;

  for (const row of rows) {
    const key = String(row["key"] ?? "");
    if (!key) continue;

    const value = String(row[locale] ?? "").trim();

    if (!value) {
      skippedEmpty++;
      continue;
    }

    if (!(key in allKeys)) {
      unknownKeys.push(key);
      continue;
    }

    toUpdate.push({ key, value });
  }

  return { toUpdate, unknownKeys, skippedEmpty };
}
