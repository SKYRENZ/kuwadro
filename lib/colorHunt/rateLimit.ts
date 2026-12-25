/**
 * Lightweight sliding-window rate limiter for Color Hunt API routes (CH.7).
 * Keyed by client IP + action scope. Process-local Map (best-effort protection
 * for serverless/dev; pair with edge/WAF rate limiting in production).
 */

interface Bucket {
  timestamps: number[];
}

const globalForRateLimit = globalThis as unknown as {
  __kuwadroRateLimitBuckets?: Map<string, Bucket>;
};

function getBuckets(): Map<string, Bucket> {
  if (!globalForRateLimit.__kuwadroRateLimitBuckets) {
    globalForRateLimit.__kuwadroRateLimitBuckets = new Map<string, Bucket>();
  }
  return globalForRateLimit.__kuwadroRateLimitBuckets;
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0]?.trim() || 'unknown';
  }
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

export function checkRateLimit(
  request: Request,
  scope: string,
  maxRequests: number,
  windowMs: number
): { allowed: true } | { allowed: false; retryAfterSec: number } {
  const ip = getClientIp(request);
  const key = `${scope}:${ip}`;
  const now = Date.now();
  const windowStart = now - windowMs;
  const buckets = getBuckets();

  // Opportunistic sweep to prevent unbounded memory growth
  if (buckets.size > 5000) {
    for (const [k, b] of buckets.entries()) {
      if (b.timestamps.every((t) => t <= windowStart)) {
        buckets.delete(k);
      }
    }
  }

  const bucket = buckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => t > windowStart);

  if (bucket.timestamps.length >= maxRequests) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldest + windowMs - now) / 1000)
    );
    buckets.set(key, bucket);
    return { allowed: false, retryAfterSec };
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);
  return { allowed: true };
}
