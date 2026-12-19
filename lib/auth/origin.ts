import "server-only";
import { DEFAULT_DEV_ORIGIN, normalizeOrigin, parseAllowedDevOrigins } from "@/lib/config/dev-origins";

/**
 * Список доверенных origins для CSRF-проверки POST/DELETE.
 *
 * - `APP_ORIGIN` — единственный доверенный origin приложения;
 * - в development дополнительно разрешены `http://localhost:3000` и origins из
 *   `ALLOWED_DEV_ORIGINS` (без переменной — только localhost);
 * - в production dev-origins не добавляются никогда.
 */
function trustedOrigins(isProduction: boolean): string[] {
  const origins: string[] = [];
  const configured = process.env.APP_ORIGIN?.trim();
  const appOrigin = configured ? normalizeOrigin(configured) : null;

  if (appOrigin) origins.push(appOrigin);

  if (!isProduction) {
    // Локальная разработка всегда доступна с localhost, даже если APP_ORIGIN
    // указывает на туннель; дальше добавляются явно разрешённые dev-origins.
    if (!origins.includes(DEFAULT_DEV_ORIGIN)) origins.push(DEFAULT_DEV_ORIGIN);

    for (const devOrigin of parseAllowedDevOrigins(process.env.ALLOWED_DEV_ORIGINS)) {
      if (!origins.includes(devOrigin)) origins.push(devOrigin);
    }
  }

  return origins;
}

export function hasTrustedOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }
  if (parsedOrigin.origin === "null") return false;

  const isProduction = process.env.NODE_ENV === "production";

  for (const trustedOrigin of trustedOrigins(isProduction)) {
    const parsedExpected = new URL(trustedOrigin);
    if (parsedExpected.origin !== parsedOrigin.origin) continue;
    if (isProduction && parsedExpected.protocol !== "https:") continue;
    return true;
  }

  return false;
}
