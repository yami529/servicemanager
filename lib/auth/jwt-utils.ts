/**
 * Parse a JWT expiration string (e.g. "24h", "7d", "30m", "3600") into seconds.
 * Supports: s (seconds), m (minutes), h (hours), d (days).
 * Falls back to 86400 (24h) if the string is not parseable.
 */
export function parseJwtExpiresIn(value: string): number {
  const match = value.match(/^(\d+)\s*(s|m|h|d)?$/i);
  if (!match) return 86400; // default 24h

  const num = parseInt(match[1], 10);
  const unit = (match[2] || "s").toLowerCase();

  switch (unit) {
    case "s":
      return num;
    case "m":
      return num * 60;
    case "h":
      return num * 3600;
    case "d":
      return num * 86400;
    default:
      return 86400;
  }
}
