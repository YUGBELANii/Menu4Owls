type Bucket = { count: number; resetAt: number };

type RateLimitOptions = {
  windowMs: number;
  max: number;
  key: string;
};

export type RateLimitResult =
  | { ok: true; remaining: number; resetAt: number }
  | { ok: false; remaining: 0; resetAt: number; retryAfterSeconds: number };

const buckets = new Map<string, Bucket>();

function cleanup(now: number) {
  // Best-effort cleanup to prevent unbounded growth in warm instances.
  if (buckets.size < 5000) return;
  for (const [k, v] of buckets) {
    if (v.resetAt <= now) buckets.delete(k);
  }
}

export function checkRateLimit(options: RateLimitOptions, now = Date.now()): RateLimitResult {
  cleanup(now);
  const existing = buckets.get(options.key);
  if (!existing || existing.resetAt <= now) {
    const resetAt = now + options.windowMs;
    buckets.set(options.key, { count: 1, resetAt });
    return { ok: true, remaining: Math.max(0, options.max - 1), resetAt };
  }
  if (existing.count >= options.max) {
    return {
      ok: false,
      remaining: 0,
      resetAt: existing.resetAt,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }
  existing.count += 1;
  return { ok: true, remaining: Math.max(0, options.max - existing.count), resetAt: existing.resetAt };
}

export function getClientIp(req: Request): string {
  // Trust platform-provided forwarding headers only as an identifier for throttling.
  // Do not expose this value in responses.
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first.slice(0, 128);
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 128);
  return "unknown";
}
