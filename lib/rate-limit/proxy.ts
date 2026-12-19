import { warnRateLimitOnce } from "./warnings";

/**
 * Доверенный заголовок с IP клиента.
 *
 * Значение по умолчанию не выбирается намеренно: без явной настройки прокси
 * любой клиент может подставить заголовок и обойти лимит, поэтому вместо
 * догадок лимит по IP просто отключается.
 */
export const SUPPORTED_PROXY_IP_HEADERS = ["x-real-ip", "x-forwarded-for"] as const;

export type TrustedProxyIpHeader = (typeof SUPPORTED_PROXY_IP_HEADERS)[number];

export const PROXY_HEADER_WARNING_KEY = "trusted-proxy-header";

export function getTrustedProxyIpHeader(
  env: NodeJS.ProcessEnv = process.env,
): TrustedProxyIpHeader | null {
  const value = env.TRUSTED_PROXY_IP_HEADER?.trim().toLowerCase();
  if (!value) return null;

  return (SUPPORTED_PROXY_IP_HEADERS as readonly string[]).includes(value)
    ? (value as TrustedProxyIpHeader)
    : null;
}

/**
 * Текст предупреждения о неработающем лимите по IP или `null`, если
 * конфигурация корректна. Значение переменной в текст не попадает.
 */
export function proxyConfigurationWarning(env: NodeJS.ProcessEnv = process.env): string | null {
  if (getTrustedProxyIpHeader(env)) return null;

  if (!env.TRUSTED_PROXY_IP_HEADER?.trim()) {
    return [
      "[rate-limit] TRUSTED_PROXY_IP_HEADER is not configured: the per-IP limit is disabled",
      "and only the per-Telegram-ID limit applies. Enforce request limits on a trusted",
      "proxy or in the infrastructure in front of the app.",
    ].join(" ");
  }

  return [
    "[rate-limit] TRUSTED_PROXY_IP_HEADER has an unsupported value (expected x-real-ip or",
    "x-forwarded-for): the per-IP limit is disabled and only the per-Telegram-ID limit applies.",
  ].join(" ");
}

/**
 * Предупреждение при старте production. Никогда не бросает исключений:
 * отсутствие переменной не должно ронять запуск приложения.
 */
export function warnAboutProxyConfiguration(
  env: NodeJS.ProcessEnv = process.env,
  now: number = Date.now(),
): boolean {
  if (env.NODE_ENV !== "production") return false;

  const warning = proxyConfigurationWarning(env);
  if (!warning) return false;

  return warnRateLimitOnce(`${PROXY_HEADER_WARNING_KEY}:startup`, warning, now);
}
