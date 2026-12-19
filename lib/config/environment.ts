/**
 * Проверка production-окружения.
 *
 * Модуль намеренно не тянет Node-модулей и `server-only`: его импортирует
 * `instrumentation.ts`, который Next.js собирает и для edge-рантайма, а также
 * unit-тесты. Все проверки чистые — принимают `env` и ничего не читают сами.
 *
 * Главное правило: в диагностике перечисляются **имена** переменных и суть
 * проблемы. Значения переменных не попадают ни в лог, ни в текст исключения.
 */

import { normalizeOrigin } from "@/lib/config/dev-origins";
import { getTrustedProxyIpHeader, SUPPORTED_PROXY_IP_HEADERS } from "@/lib/rate-limit/proxy";
import { warnRateLimitOnce } from "@/lib/rate-limit/warnings";

export const STRICT_ENV_CHECK_VARIABLE = "STRICT_ENV_CHECK";

/** Telegram-токены обычно длиной 45–46 символов; 40 — безопасный минимум. */
export const MIN_TELEGRAM_BOT_TOKEN_LENGTH = 40;

/** Диагностический токен должен быть не короче обычного секрета. */
export const MIN_DB_CHECK_TOKEN_LENGTH = 32;

export const ENVIRONMENT_WARNING_KEY = "production-environment";

export type EnvironmentIssueKind = "error" | "warning";

export type EnvironmentIssue = {
  variable: string;
  /** Человеческое описание проблемы без значения переменной. */
  problem: string;
  kind: EnvironmentIssueKind;
};

export type EnvironmentCheckResult = {
  /** Проблемы обязательных переменных: в строгом режиме останавливают старт. */
  errors: EnvironmentIssue[];
  /** Проблемы необязательных переменных: только предупреждение. */
  warnings: EnvironmentIssue[];
  ok: boolean;
};

const REQUIRED_POSTGRES_VARIABLES = [
  "PGHOST",
  "PGPORT",
  "PGDATABASE",
  "PGUSER",
  "PGPASSWORD",
] as const;

function error(variable: string, problem: string): EnvironmentIssue {
  return { variable, problem, kind: "error" };
}

function warning(variable: string, problem: string): EnvironmentIssue {
  return { variable, problem, kind: "warning" };
}

function read(env: NodeJS.ProcessEnv, name: string): string {
  return env[name]?.trim() ?? "";
}

/**
 * Проверяет production-конфигурацию.
 *
 * Ошибки (обязательные): `APP_ORIGIN`, `TELEGRAM_BOT_TOKEN`, `PGHOST`,
 * `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`.
 *
 * Предупреждения (необязательные): `TRUSTED_PROXY_IP_HEADER` с
 * неподдерживаемым значением, слишком короткий `DB_CHECK_TOKEN`,
 * `ALLOWED_DEV_ORIGINS` в production (игнорируется).
 */
export function checkProductionEnvironment(env: NodeJS.ProcessEnv = process.env): EnvironmentCheckResult {
  const errors: EnvironmentIssue[] = [];
  const warnings: EnvironmentIssue[] = [];

  // APP_ORIGIN — единственный доверенный Origin; без него все POST → 403,
  // а с не-HTTPS значением браузер не пришлёт production-cookie.
  const appOrigin = read(env, "APP_ORIGIN");
  if (!appOrigin) {
    errors.push(error("APP_ORIGIN", "не задана"));
  } else {
    const normalized = normalizeOrigin(appOrigin);
    if (!normalized) {
      errors.push(error("APP_ORIGIN", "должна быть абсолютной ссылкой-источником без пути и параметров"));
    } else if (!normalized.startsWith("https://")) {
      errors.push(error("APP_ORIGIN", "в production должна использовать https"));
    }
  }

  // TELEGRAM_BOT_TOKEN проверяет подпись initData и служит ключом HMAC лимитов.
  const botToken = read(env, "TELEGRAM_BOT_TOKEN");
  if (!botToken) {
    errors.push(error("TELEGRAM_BOT_TOKEN", "не задан"));
  } else if (botToken.length < MIN_TELEGRAM_BOT_TOKEN_LENGTH) {
    errors.push(
      error("TELEGRAM_BOT_TOKEN", `короче ${MIN_TELEGRAM_BOT_TOKEN_LENGTH} символов`),
    );
  }

  for (const name of REQUIRED_POSTGRES_VARIABLES) {
    const value = name === "PGPASSWORD" ? (env[name] ?? "") : read(env, name);
    if (!value.trim()) {
      errors.push(error(name, "не задана"));
      continue;
    }
    if (name === "PGPASSWORD") continue;

    if (/\s/.test(value)) {
      errors.push(error(name, "содержит пробельные символы"));
      continue;
    }

    if (name === "PGPORT") {
      const port = Number(value);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        errors.push(error("PGPORT", "должен быть целым числом от 1 до 65535"));
      }
    }
  }

  // Необязательные переменные: их отсутствие не мешает запуску.
  const proxyHeader = read(env, "TRUSTED_PROXY_IP_HEADER");
  if (proxyHeader && !getTrustedProxyIpHeader(env)) {
    warnings.push(
      warning(
        "TRUSTED_PROXY_IP_HEADER",
        `имеет неподдерживаемое значение (ожидается ${SUPPORTED_PROXY_IP_HEADERS.join(" или ")})`,
      ),
    );
  }

  const dbCheckToken = read(env, "DB_CHECK_TOKEN");
  if (dbCheckToken && dbCheckToken.length < MIN_DB_CHECK_TOKEN_LENGTH) {
    warnings.push(
      warning("DB_CHECK_TOKEN", `короче ${MIN_DB_CHECK_TOKEN_LENGTH} символов`),
    );
  }

  if (read(env, "ALLOWED_DEV_ORIGINS")) {
    warnings.push(warning("ALLOWED_DEV_ORIGINS", "в production игнорируется"));
  }

  return { errors, warnings, ok: errors.length === 0 };
}

/** Строка диагностики: имя переменной и проблема, без значения. */
export function formatEnvironmentIssue(issue: EnvironmentIssue): string {
  return `${issue.variable}: ${issue.problem}`;
}

/** Готовит текст предупреждения/ошибки для лога. */
export function formatEnvironmentReport(result: EnvironmentCheckResult): string {
  const lines = ["[env] Production configuration problems detected."];

  if (result.errors.length > 0) {
    lines.push("  Ошибки (обязательные переменные):");
    for (const issue of result.errors) lines.push(`  - ${formatEnvironmentIssue(issue)}`);
  }
  if (result.warnings.length > 0) {
    lines.push("  Предупреждения (необязательные переменные):");
    for (const issue of result.warnings) lines.push(`  - ${formatEnvironmentIssue(issue)}`);
  }

  lines.push("  Значения переменных намеренно не выводятся.");
  return lines.join("\n");
}

export function isStrictEnvironmentCheck(env: NodeJS.ProcessEnv = process.env): boolean {
  return read(env, STRICT_ENV_CHECK_VARIABLE) === "1";
}

export class EnvironmentConfigurationError extends Error {
  readonly issues: EnvironmentIssue[];

  constructor(issues: EnvironmentIssue[]) {
    super(
      [
        "Некорректная production-конфигурация; запуск остановлен (STRICT_ENV_CHECK=1).",
        ...issues.map((issue) => `- ${formatEnvironmentIssue(issue)}`),
      ].join("\n"),
    );
    this.name = "EnvironmentConfigurationError";
    this.issues = issues;
  }
}

/**
 * Политика запуска production.
 *
 * - не в production — ничего не делает;
 * - корректная конфигурация — молчит;
 * - некорректная без `STRICT_ENV_CHECK=1` — одно предупреждение в лог;
 * - некорректная со `STRICT_ENV_CHECK=1` — бросает
 *   `EnvironmentConfigurationError`, сервер не стартует.
 */
export function applyProductionEnvironmentPolicy(
  env: NodeJS.ProcessEnv = process.env,
  now: number = Date.now(),
): EnvironmentCheckResult {
  const result = checkProductionEnvironment(env);
  if (env.NODE_ENV !== "production") return result;

  // TRUSTED_PROXY_IP_HEADER подробно описывает warnAboutProxyConfiguration()
  // (и когда переменная не задана, и когда значение неподдерживаемое),
  // поэтому в сводке его не дублируем.
  const warnings = result.warnings.filter((issue) => issue.variable !== "TRUSTED_PROXY_IP_HEADER");
  const report = { errors: result.errors, warnings, ok: result.ok };

  if (!result.ok) {
    if (isStrictEnvironmentCheck(env)) throw new EnvironmentConfigurationError(result.errors);
    warnRateLimitOnce(ENVIRONMENT_WARNING_KEY, formatEnvironmentReport(report), now);
    return result;
  }

  if (warnings.length > 0) {
    warnRateLimitOnce(ENVIRONMENT_WARNING_KEY, formatEnvironmentReport(report), now);
  }

  return result;
}
