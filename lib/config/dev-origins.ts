/**
 * Единый разбор списка dev-origins (`ALLOWED_DEV_ORIGINS`).
 *
 * Модуль намеренно не подключает `server-only`: его импортирует и серверная
 * проверка `lib/auth/origin.ts`, и `next.config.ts`, чтобы список разрешённых
 * dev-хостов в Next.js не расходился с проверкой приложения.
 */

/** По умолчанию в development разрешён только локальный адрес приложения. */
export const DEFAULT_DEV_ORIGIN = "http://localhost:3000";

/** Защита от случайно огромного списка в переменной окружения. */
export const MAX_DEV_ORIGINS = 10;

/**
 * Приводит значение к каноническому origin.
 * Возвращает `null` для всего, что не является абсолютным http(s)-origin:
 * wildcard, относительные пути, query/hash, учётные данные, другие схемы.
 */
export function normalizeOrigin(value: string): string | null {
  const candidate = value.trim();
  if (!candidate || candidate.length > 300) return null;
  if (candidate.includes("*")) return null;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.pathname !== "/" || parsed.search || parsed.hash) return null;
  if (parsed.origin === "null") return null;

  return parsed.origin;
}

/**
 * Разбирает `ALLOWED_DEV_ORIGINS` (список через запятую).
 * Некорректные значения молча отбрасываются; если не осталось ни одного
 * корректного — возвращается значение по умолчанию.
 */
export function parseAllowedDevOrigins(raw: string | undefined): string[] {
  const origins: string[] = [];

  for (const entry of (raw ?? "").split(",")) {
    const origin = normalizeOrigin(entry);
    if (origin && !origins.includes(origin)) origins.push(origin);
    if (origins.length >= MAX_DEV_ORIGINS) break;
  }

  return origins.length > 0 ? origins : [DEFAULT_DEV_ORIGIN];
}

/**
 * Хосты для `allowedDevOrigins` в `next.config.ts`: Next.js ожидает имена
 * хостов, при этом часть его проверок сравнивает строку с портом, а часть —
 * без него. Возвращаем оба варианта, чтобы не зависеть от этой детали.
 */
export function devOriginHosts(raw: string | undefined): string[] {
  const hosts: string[] = [];

  for (const origin of parseAllowedDevOrigins(raw)) {
    const { host, hostname } = new URL(origin);
    for (const candidate of [host, hostname]) {
      if (candidate && !hosts.includes(candidate)) hosts.push(candidate);
    }
  }

  return hosts;
}
