/** Serialize a Prisma Decimal or numeric value to a plain string. */
export function serializeDecimal(value: { toString(): string } | null | undefined): string | null {
  return value != null ? value.toString() : null;
}

/** Serialize a Date to ISO string, or null if absent. */
export function serializeDate(value: Date | null | undefined): string | null {
  return value instanceof Date ? value.toISOString() : null;
}
