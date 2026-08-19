/**
 * Redis-backed rate limiter with in-memory fallback
 *
 * Uses atomic Lua scripts for fixed-window counting. Falls back to an
 * in-memory Map if Redis is unavailable.
 */

import { redis } from "@/lib/db/redis";

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const memoryStore = new Map<string, RateLimitEntry>();

// Cleanup old in-memory entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of memoryStore.entries()) {
    if (entry.resetAt < now) {
      memoryStore.delete(key);
    }
  }
}, 5 * 60 * 1000);

// Atomic INCR + EXPIRE on first hit
const INCR_AND_EXPIRE = `
  local current = redis.call('INCR', KEYS[1])
  if current == 1 then
    redis.call('EXPIRE', KEYS[1], ARGV[1])
  end
  return current
`;

export interface RateLimitConfig {
  /**
   * Maximum number of requests allowed within the window
   */
  maxRequests: number;

  /**
   * Time window in milliseconds
   */
  windowMs: number;

  /**
   * Unique identifier for this rate limit (e.g., 'graphql', 'api')
   */
  identifier?: string;
}

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
}

function buildKey(key: string, identifier: string): string {
  return `ratelimit:${identifier}:${key}`;
}

function memoryCheckRateLimit(
  key: string,
  config: RateLimitConfig
): RateLimitResult {
  const now = Date.now();
  const rateLimitKey = buildKey(key, config.identifier || "default");

  let entry = memoryStore.get(rateLimitKey);

  if (!entry || entry.resetAt < now) {
    entry = {
      count: 1,
      resetAt: now + config.windowMs,
    };
    memoryStore.set(rateLimitKey, entry);

    return {
      success: true,
      limit: config.maxRequests,
      remaining: config.maxRequests - 1,
      resetAt: entry.resetAt,
    };
  }

  entry.count++;

  if (entry.count > config.maxRequests) {
    return {
      success: false,
      limit: config.maxRequests,
      remaining: 0,
      resetAt: entry.resetAt,
    };
  }

  return {
    success: true,
    limit: config.maxRequests,
    remaining: Math.max(0, config.maxRequests - entry.count),
    resetAt: entry.resetAt,
  };
}

function memoryGetRateLimitInfo(
  key: string,
  config: RateLimitConfig
): RateLimitResult {
  const now = Date.now();
  const rateLimitKey = buildKey(key, config.identifier || "default");
  const entry = memoryStore.get(rateLimitKey);

  if (!entry || entry.resetAt < now) {
    return {
      success: true,
      limit: config.maxRequests,
      remaining: config.maxRequests,
      resetAt: now + config.windowMs,
    };
  }

  return {
    success: entry.count <= config.maxRequests,
    limit: config.maxRequests,
    remaining: Math.max(0, config.maxRequests - entry.count),
    resetAt: entry.resetAt,
  };
}

function memoryResetRateLimit(key: string, identifier = "default"): void {
  const rateLimitKey = buildKey(key, identifier);
  memoryStore.delete(rateLimitKey);
}

/**
 * Check if request is within rate limit (Redis-backed with in-memory fallback)
 */
export async function checkRateLimit(
  key: string,
  config: RateLimitConfig
): Promise<RateLimitResult> {
  if (process.env.DISABLE_RATE_LIMIT === "true") {
    return {
      success: true,
      limit: config.maxRequests,
      remaining: config.maxRequests,
      resetAt: Date.now() + config.windowMs,
    };
  }

  const redisKey = buildKey(key, config.identifier || "default");
  const windowSec = Math.ceil(config.windowMs / 1000);
  const now = Date.now();

  try {
    const count = (await redis.eval(
      INCR_AND_EXPIRE,
      1,
      redisKey,
      windowSec
    )) as number;

    // Estimate resetAt from the current time + window
    // Redis TTL is set from first request, so we estimate based on now
    const resetAt = now + config.windowMs;

    if (count > config.maxRequests) {
      return {
        success: false,
        limit: config.maxRequests,
        remaining: 0,
        resetAt,
      };
    }

    return {
      success: true,
      limit: config.maxRequests,
      remaining: Math.max(0, config.maxRequests - count),
      resetAt,
    };
  } catch {
    // Redis unavailable — fall back to in-memory
    return memoryCheckRateLimit(key, config);
  }
}

/**
 * Get rate limit info without incrementing counter
 */
export async function getRateLimitInfo(
  key: string,
  config: RateLimitConfig
): Promise<RateLimitResult> {
  const redisKey = buildKey(key, config.identifier || "default");
  const now = Date.now();

  try {
    const countRaw = await redis.get(redisKey);
    const count = countRaw ? parseInt(countRaw, 10) : 0;
    const ttl = await redis.ttl(redisKey);
    const resetAt = ttl > 0 ? now + ttl * 1000 : now + config.windowMs;

    return {
      success: count < config.maxRequests,
      limit: config.maxRequests,
      remaining: Math.max(0, config.maxRequests - count),
      resetAt,
    };
  } catch {
    return memoryGetRateLimitInfo(key, config);
  }
}

/**
 * Reset rate limit for a key
 */
export async function resetRateLimit(
  key: string,
  identifier = "default"
): Promise<void> {
  const redisKey = buildKey(key, identifier);

  try {
    await redis.del(redisKey);
  } catch {
    // Ignore Redis errors
  }

  memoryResetRateLimit(key, identifier);
}

/**
 * Get client identifier from request
 */
export function getClientIdentifier(req: Request): string {
  // Try to get IP from headers (works with proxies)
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }

  const realIp = req.headers.get("x-real-ip");
  if (realIp) {
    return realIp;
  }

  // Fallback to a default
  return "unknown";
}
