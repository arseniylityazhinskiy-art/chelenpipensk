import "server-only";
import { timingSafeEqual } from "node:crypto";
import { getPool } from "@/lib/db";

/** Срок актуальности результата пробы: публичный мониторинг видит данные не старше 30 секунд. */
export const HEALTH_CACHE_TTL_MS = 30_000;

/** Принудительная диагностическая проба по токену — не чаще одного раза в 5 секунд. */
export const FORCED_PROBE_MIN_INTERVAL_MS = 5_000;

/** Переменная окружения с токеном доступа к подробной диагностике. */
export const DB_CHECK_TOKEN_ENV = "DB_CHECK_TOKEN";

export type DatabaseHealthChecks = {
  database: boolean;
  catalogVersion16: boolean;
};

export type DatabaseHealthErrorCode = "database_unreachable" | "catalog_version_missing";

export type DatabaseHealth = {
  ok: boolean;
  checkedAt: string;
  checks: DatabaseHealthChecks;
  errorCode?: DatabaseHealthErrorCode;
};

type HealthCacheState = {
  entry?: { health: DatabaseHealth; probedAt: number; expiresAt: number };
  inFlight?: Promise<DatabaseHealth>;
};

declare global {
  // Кеш живёт на globalThis, чтобы пережить горячую перезагрузку Next.js
  // и не создавать второй экземпляр кеша в одном процессе.
  var dbHealthCacheState: HealthCacheState | undefined;
}

function cacheState(): HealthCacheState {
  globalThis.dbHealthCacheState ??= {};
  return globalThis.dbHealthCacheState;
}

/** Сбрасывает кеш; используется только тестами. */
export function resetDatabaseHealthCache(): void {
  globalThis.dbHealthCacheState = {};
}

function failure(checkedAt: string, errorCode: DatabaseHealthErrorCode): DatabaseHealth {
  return {
    ok: false,
    checkedAt,
    checks: { database: false, catalogVersion16: false },
    errorCode,
  };
}

/**
 * Выполняет одну пробу базы. Любая ошибка драйвера превращается в
 * `database_unreachable` без текста, адреса сервера, имени базы и стека.
 */
async function probeDatabase(now: number): Promise<DatabaseHealth> {
  const checkedAt = new Date(now).toISOString();

  try {
    const pool = getPool();
    const database = await pool.query<{ result: number }>("SELECT 1 AS result");
    if (database.rows[0]?.result !== 1) return failure(checkedAt, "database_unreachable");

    const catalog = await pool.query<{ found: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM public.catalog_releases WHERE version = $1 AND content_hash = $2) AS found`,
      ["1.6", "27b5d3e396d08d6767be7f58901d608fc9db8ff33b217930014c9d33148ed8c7"],
    );
    const found = catalog.rows[0]?.found === true;

    return {
      ok: found,
      checkedAt,
      checks: { database: true, catalogVersion16: found },
      ...(found ? {} : { errorCode: "catalog_version_missing" as const }),
    };
  } catch {
    return failure(checkedAt, "database_unreachable");
  }
}

/** Single-flight: параллельные запросы ожидают одну и ту же пробу. */
async function probeOnce(now: number): Promise<DatabaseHealth> {
  const state = cacheState();
  if (state.inFlight) return state.inFlight;

  const pending = probeDatabase(now).then((health) => {
    state.entry = { health, probedAt: now, expiresAt: now + HEALTH_CACHE_TTL_MS };
    return health;
  });
  state.inFlight = pending;

  try {
    return await pending;
  } finally {
    if (state.inFlight === pending) state.inFlight = undefined;
  }
}

/**
 * Возвращает состояние базы из кеша или запускает пробу.
 * Просроченный результат никогда не выдаётся как актуальный: после истечения
 * TTL выполняется новая проба, а её отказ отдаётся как `ok: false`.
 */
export async function getDatabaseHealth(
  options: { force?: boolean; now?: number } = {},
): Promise<{ health: DatabaseHealth; stale: boolean }> {
  const now = options.now ?? Date.now();
  const state = cacheState();
  const entry = state.entry;

  if (options.force) {
    if (entry && now - entry.probedAt < FORCED_PROBE_MIN_INTERVAL_MS) {
      return { health: entry.health, stale: now >= entry.expiresAt };
    }
    return { health: await probeOnce(now), stale: false };
  }

  if (entry && now < entry.expiresAt) return { health: entry.health, stale: false };
  if (state.inFlight) return { health: await state.inFlight, stale: false };

  return { health: await probeOnce(now), stale: false };
}

/**
 * Проверяет `Authorization: Bearer <DB_CHECK_TOKEN>`.
 * Сравнение выполняется через timingSafeEqual; при разной длине строк
 * сравнение не производится, поэтому функция не бросает исключений.
 */
export function isDiagnosticsAuthorized(
  authorization: string | null,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const expected = env[DB_CHECK_TOKEN_ENV]?.trim();
  if (!expected || !authorization) return false;

  const match = /^Bearer[ ]+(.+)$/i.exec(authorization.trim());
  if (!match) return false;

  const providedBytes = Buffer.from(match[1].trim(), "utf8");
  const expectedBytes = Buffer.from(expected, "utf8");
  if (providedBytes.length !== expectedBytes.length) return false;

  return timingSafeEqual(providedBytes, expectedBytes);
}
