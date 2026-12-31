import "server-only";
import { createHmac } from "node:crypto";
import type { Pool } from "pg";
import { warnRateLimitOnce } from "./warnings";

/**
 * Общий механизм ограничения частоты запросов поверх `public.auth_rate_limits`.
 *
 * Ключ строки — HMAC-SHA256 от `<scope>-rate-limit:<subject>`: сырые IP,
 * Telegram ID и player.id в базу не попадают, а разные scope физически не
 * пересекаются. Изменение схемы не требуется: таблица хранит только хеш,
 * начало окна и счётчик.
 */

export type RateLimitScope = "telegram-auth" | "pack-open" | "card-craft";

export type RateLimitPolicy = {
  scope: RateLimitScope;
  windowSeconds: number;
  maxRequests: number;
};

export const AUTH_RATE_LIMIT_POLICY: RateLimitPolicy = {
  scope: "telegram-auth",
  windowSeconds: 10 * 60,
  maxRequests: 20,
};

export const PACK_OPEN_RATE_LIMIT_POLICY: RateLimitPolicy = {
  scope: "pack-open",
  windowSeconds: 10 * 60,
  maxRequests: 60,
};

export type RateLimitDecision =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number };

const CLEANUP_EVERY_REQUESTS = 100;

declare global {
  // Keep the cleanup cadence stable across Next.js development hot reloads.
  var authRateLimitCleanupCounter: number | undefined;
}

/** Ключ строки в `public.auth_rate_limits` для пары scope/subject. */
export function rateLimitKeyHash(
  secret: string,
  policy: Pick<RateLimitPolicy, "scope">,
  subject: string,
): Buffer {
  return createHmac("sha256", secret).update(`${policy.scope}-rate-limit:${subject}`).digest();
}

export async function consumeRateLimit(
  pool: Pick<Pool, "query">,
  options: { secret: string; policy: RateLimitPolicy; subject: string },
): Promise<RateLimitDecision> {
  const { secret, policy, subject } = options;
  const keyHash = rateLimitKeyHash(secret, policy, subject);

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
    [keyHash, policy.windowSeconds, policy.maxRequests],
  );

  const row = result.rows[0];
  if (!row) throw new Error("Rate limit query returned no result.");

  globalThis.authRateLimitCleanupCounter = (globalThis.authRateLimitCleanupCounter ?? 0) + 1;
  if (globalThis.authRateLimitCleanupCounter >= CLEANUP_EVERY_REQUESTS) {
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

  if (row.request_count <= policy.maxRequests) return { allowed: true };

  const windowEnd = new Date(row.window_ends_at).getTime();
  return {
    allowed: false,
    retryAfterSeconds: Math.max(1, Math.ceil((windowEnd - Date.now()) / 1000)),
  };
}

export { warnRateLimitOnce };
