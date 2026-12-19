import "server-only";
import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import type { Pool } from "pg";

const WINDOW_SECONDS = 10 * 60;
const MAX_REQUESTS_PER_WINDOW = 20;

declare global {
  // Keep the cleanup cadence stable across Next.js development hot reloads.
  var authRateLimitCleanupCounter: number | undefined;
}

export function getRequestAddress(request: Request): string | null {
  // Only enable this after the ingress proxy is configured to overwrite x-real-ip
  // or append its observed client address to x-forwarded-for.
  const trustedHeader = process.env.TRUSTED_PROXY_IP_HEADER?.toLowerCase();
  if (trustedHeader !== "x-real-ip" && trustedHeader !== "x-forwarded-for") return null;

  const header = request.headers.get(trustedHeader);
  const address = trustedHeader === "x-forwarded-for"
    ? header?.split(",").at(-1)?.trim()
    : header?.trim();
  if (!address || address.length > 45 || isIP(address) === 0) return null;
  return address;
}

export async function checkAuthRateLimit(
  pool: Pick<Pool, "query">,
  request: Request,
  secret: string,
  telegramId?: string,
): Promise<{ allowed: true } | { allowed: false; retryAfterSeconds: number }> {
  const address = getRequestAddress(request);
  // Without a configured trusted proxy address, use a shared conservative bucket.
  // This avoids header spoofing bypasses but can reduce availability under abuse.
  const rateLimitSubject = telegramId
    ? `telegram-id:${telegramId}`
    : address
      ? `client-ip:${address}`
      : "client-ip:untrusted-or-missing";
  const keyHash = createHmac("sha256", secret)
    .update(`telegram-auth-rate-limit:${rateLimitSubject}`)
    .digest();
  const result = await pool.query<{
    request_count: number;
    window_ends_at: Date | string;
  }>(
    `INSERT INTO public.auth_rate_limits (key_hash, window_started_at, request_count)
     VALUES ($1, now(), 1)
     ON CONFLICT (key_hash) DO UPDATE
       SET window_started_at = CASE
             WHEN auth_rate_limits.window_started_at <= now() - make_interval(secs => $2::int)
               THEN now()
             ELSE auth_rate_limits.window_started_at
           END,
           request_count = CASE
             WHEN auth_rate_limits.window_started_at <= now() - make_interval(secs => $2::int)
               THEN 1
             ELSE LEAST(auth_rate_limits.request_count + 1, $3::int + 1)
           END,
           updated_at = now()
     RETURNING request_count,
               window_started_at + make_interval(secs => $2::int) AS window_ends_at`,
    [keyHash, WINDOW_SECONDS, MAX_REQUESTS_PER_WINDOW],
  );

  const row = result.rows[0];
  if (!row) throw new Error("Rate limit query returned no result.");

  globalThis.authRateLimitCleanupCounter = (globalThis.authRateLimitCleanupCounter ?? 0) + 1;
  if (globalThis.authRateLimitCleanupCounter >= 100) {
    globalThis.authRateLimitCleanupCounter = 0;
    try {
      await pool.query(
        `WITH stale AS (
           SELECT key_hash
             FROM public.auth_rate_limits
            WHERE window_started_at < now() - interval '1 day'
            ORDER BY window_started_at
            LIMIT 500
         )
         DELETE FROM public.auth_rate_limits AS limits
          USING stale
          WHERE limits.key_hash = stale.key_hash
            AND limits.window_started_at < now() - interval '1 day'`,
      );
    } catch {
      // Cleanup is best-effort; do not log client identifiers or database details.
    }
  }

  if (row.request_count <= MAX_REQUESTS_PER_WINDOW) return { allowed: true };

  const windowEnd = new Date(row.window_ends_at).getTime();
  return {
    allowed: false,
    retryAfterSeconds: Math.max(1, Math.ceil((windowEnd - Date.now()) / 1000)),
  };
}
