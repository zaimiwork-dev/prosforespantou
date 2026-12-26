// src/lib/rate-limit.ts
const attempts = new Map<string, { count: number; resetAt: number }>();
/** Above this the windows that have ended are dropped: every new address leaves a key behind. */
const SWEEP_AT = 5_000;
let nextSweep = 0;

export const rateLimitKeys = (): number => attempts.size;

/**
 * Basic in-memory rate limiter.
 * Note: Resets on server restart/cold start.
 */
export function checkRateLimit(key: string, max = 5, windowMs = 60_000): boolean {
  const now = Date.now();
  if (attempts.size > SWEEP_AT && now >= nextSweep) {
    nextSweep = now + 10_000;
    for (const [k, v] of attempts) if (v.resetAt < now) attempts.delete(k);
  }
  const entry = attempts.get(key);

  if (!entry || entry.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (entry.count >= max) {
    return false;
  }

  entry.count++;
  return true;
}
