import "server-only";
import { isIP } from "node:net";
import type { Pool } from "pg";
import { getTrustedProxyIpHeader } from "@/lib/rate-limit/proxy";
import {
  AUTH_RATE_LIMIT_POLICY,
  consumeRateLimit,
  type RateLimitDecision,
} from "@/lib/rate-limit/core";
import { warnRateLimitOnce } from "@/lib/rate-limit/warnings";

export const MISSING_TRUSTED_IP_WARNING_KEY = "auth-attempt-without-trusted-ip";

const MISSING_TRUSTED_IP_WARNING = [
  "[rate-limit] Trusted client IP is unavailable (TRUSTED_PROXY_IP_HEADER is not configured",
  "or has an unsupported value): the preliminary per-IP check is skipped, only the",
  "per-Telegram-ID limit applies. Enforce request limits on a trusted proxy or in the",
  "infrastructure in front of the app.",
].join(" ");

export function getRequestAddress(request: Request): string | null {
  // Only enable this after the ingress proxy is configured to overwrite x-real-ip
  // or append its observed client address to x-forwarded-for.
  const trustedHeader = getTrustedProxyIpHeader();
  if (!trustedHeader) return null;

  const header = request.headers.get(trustedHeader);
  const address = trustedHeader === "x-forwarded-for"
    ? header?.split(",").at(-1)?.trim()
    : header?.trim();
  if (!address || address.length > 45 || isIP(address) === 0) return null;
  return address;
}

/**
 * Лимит авторизации: 20 запросов за 10 минут.
 *
 * - по IP — когда доступен доверенный IP клиента;
 * - по Telegram ID — всегда после проверки initData.
 *
 * Без доверенного IP общая корзина не используется: пропускается только
 * предварительная проверка по IP, а индивидуальный лимит по Telegram ID
 * продолжает работать. Об этом пишется предупреждение (не чаще раза в 60 с).
 */
export async function checkAuthRateLimit(
  pool: Pick<Pool, "query">,
  request: Request,
  secret: string,
  telegramId?: string,
): Promise<RateLimitDecision> {
  if (telegramId) {
    return consumeRateLimit(pool, {
      secret,
      policy: AUTH_RATE_LIMIT_POLICY,
      subject: `telegram-id:${telegramId}`,
    });
  }

  const address = getRequestAddress(request);
  if (!address) {
    warnRateLimitOnce(MISSING_TRUSTED_IP_WARNING_KEY, MISSING_TRUSTED_IP_WARNING);
    return { allowed: true };
  }

  return consumeRateLimit(pool, {
    secret,
    policy: AUTH_RATE_LIMIT_POLICY,
    subject: `client-ip:${address}`,
  });
}
