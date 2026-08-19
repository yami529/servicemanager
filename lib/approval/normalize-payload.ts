/**
 * Normalize an approval payload before hashing/verifying.
 *
 * MongoDB's BSON round-trip turns `undefined` values into `null`, but
 * `JSON.stringify` drops `undefined` keys. Without normalization the hash
 * computed at request creation can differ from the hash computed on the
 * document retrieved from MongoDB, which makes the approval system flag the
 * request as tampered even though nothing malicious changed.
 */
export function normalizePayload(payload: unknown): unknown {
  if (payload === undefined) {
    return null;
  }

  if (payload === null || typeof payload !== "object") {
    return payload;
  }

  if (Array.isArray(payload)) {
    return payload.map(normalizePayload);
  }

  if (payload instanceof Date) {
    return payload;
  }

  const normalized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    normalized[key] = normalizePayload(value);
  }

  return normalized;
}
