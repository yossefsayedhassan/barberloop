/**
 * Small sliding-window limiter for API routes. Per-instance memory: good for a single
 * Vercel region / small fleet. For multi-region scale swap for Upstash Redis (same interface).
 * The database adds its own hard limits (duplicate-scan window, PIN lockout).
 */
const buckets = new Map<string, number[]>();

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const arr = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= limit) {
    buckets.set(key, arr);
    return false;
  }
  arr.push(now);
  buckets.set(key, arr);
  if (buckets.size > 10_000) buckets.clear();
  return true;
}
