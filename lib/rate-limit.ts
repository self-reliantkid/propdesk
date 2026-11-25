// Small in-memory rate limiter for sensitive or expensive actions (password checks, 2FA codes,
// exports, imports, reports). Sign-in uses the database-backed limiter in lib/login.ts instead,
// so it also works across several app processes.
const buckets = new Map<string, { count: number; reset: number }>();

export class RateLimitError extends Error {}

/** Throws RateLimitError when `key` was used more than `max` times in `windowSec` seconds. */
export function rateLimit(key: string, max: number, windowSec: number) {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowSec * 1000 });
    if (buckets.size > 10_000) for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
    return;
  }
  b.count++;
  if (b.count > max) {
    const mins = Math.ceil((b.reset - now) / 60_000);
    throw new RateLimitError(`Too many attempts. Please wait ${mins} minute${mins === 1 ? "" : "s"} and try again.`);
  }
}

export function rateLimitResponse(key: string, max: number, windowSec: number): Response | null {
  try {
    rateLimit(key, max, windowSec);
    return null;
  } catch (e) {
    return new Response((e as Error).message, { status: 429, headers: { "Retry-After": String(windowSec) } });
  }
}
