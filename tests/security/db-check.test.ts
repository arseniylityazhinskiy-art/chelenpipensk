import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ getPool: vi.fn() }));

import { getPool } from "@/lib/db";
import {
  DB_CHECK_TOKEN_ENV,
  FORCED_PROBE_MIN_INTERVAL_MS,
  HEALTH_CACHE_TTL_MS,
  getDatabaseHealth,
  isDiagnosticsAuthorized,
  resetDatabaseHealthCache,
} from "@/lib/health/database-health";
import { GET } from "@/app/api/db-check/route";

const TOKEN = "db-check-token";
const URL = "https://game.example/api/db-check";

type PoolQuery = (sql: string) => Promise<{ rows: unknown[] }>;

/** Пул, который отвечает на обе пробы успехом. */
function healthyPool(): ReturnType<typeof vi.fn> {
  const query = vi.fn<PoolQuery>(async (sql: string) =>
    sql.includes("catalog_releases")
      ? { rows: [{ found: true }] }
      : { rows: [{ result: 1 }] },
  );
  vi.mocked(getPool).mockReturnValue({ query } as never);
  return query;
}

/** Пул, который отвечает отказом с «секретными» деталями драйвера. */
function brokenPool(): ReturnType<typeof vi.fn> {
  const query = vi.fn<PoolQuery>(async () => {
    throw new Error("connect ECONNREFUSED 10.0.0.5:5432 database=production password=hunter2");
  });
  vi.mocked(getPool).mockReturnValue({ query } as never);
  return query;
}

function authorizedRequest(token = TOKEN): Request {
  return new Request(URL, { headers: { authorization: `Bearer ${token}` } });
}

beforeEach(() => {
  vi.mocked(getPool).mockReset();
  resetDatabaseHealthCache();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("кеш состояния базы", () => {
  it("отдаёт результат из кеша 30 секунд, затем выполняет новую пробу", async () => {
    const query = healthyPool();

    expect((await getDatabaseHealth({ now: 0 })).health.ok).toBe(true);
    expect(query).toHaveBeenCalledTimes(2);

    expect((await getDatabaseHealth({ now: HEALTH_CACHE_TTL_MS - 1 })).health.ok).toBe(true);
    expect(query).toHaveBeenCalledTimes(2);

    await getDatabaseHealth({ now: HEALTH_CACHE_TTL_MS + 1 });
    expect(query).toHaveBeenCalledTimes(4);
  });

  it("кеширует и отрицательный результат", async () => {
    const query = brokenPool();

    const first = await getDatabaseHealth({ now: 0 });
    expect(first.health.ok).toBe(false);
    expect(first.health.errorCode).toBe("database_unreachable");
    expect(query).toHaveBeenCalledTimes(1);

    const cached = await getDatabaseHealth({ now: HEALTH_CACHE_TTL_MS - 1 });
    expect(cached.health.ok).toBe(false);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("обнаруживает восстановление базы после истечения TTL", async () => {
    brokenPool();
    expect((await getDatabaseHealth({ now: 0 })).health.ok).toBe(false);

    healthyPool();
    expect((await getDatabaseHealth({ now: HEALTH_CACHE_TTL_MS - 1 })).health.ok).toBe(false);
    const recovered = await getDatabaseHealth({ now: HEALTH_CACHE_TTL_MS + 1 });

    expect(recovered.health.ok).toBe(true);
    expect(recovered.health.checks).toEqual({ database: true, catalogVersion15: true });
  });

  it("не выдаёт просроченный успешный результат как актуальный", async () => {
    healthyPool();
    expect((await getDatabaseHealth({ now: 0 })).health.ok).toBe(true);

    brokenPool();
    const afterTtl = await getDatabaseHealth({ now: HEALTH_CACHE_TTL_MS + 1 });

    expect(afterTtl.health.ok).toBe(false);
    expect(afterTtl.stale).toBe(false);
  });

  it("ограничивает принудительную пробу одним разом в 5 секунд", async () => {
    const query = healthyPool();

    await getDatabaseHealth({ now: 0 });
    expect(query).toHaveBeenCalledTimes(2);

    const tooEarly = await getDatabaseHealth({ force: true, now: FORCED_PROBE_MIN_INTERVAL_MS - 1 });
    expect(tooEarly.health.ok).toBe(true);
    expect(tooEarly.stale).toBe(false);
    expect(query).toHaveBeenCalledTimes(2);

    await getDatabaseHealth({ force: true, now: FORCED_PROBE_MIN_INTERVAL_MS + 1 });
    expect(query).toHaveBeenCalledTimes(4);
  });

  it("выполняет одну пробу на 100 параллельных запросов", async () => {
    const query = healthyPool();

    const responses = await Promise.all(
      Array.from({ length: 100 }, () => GET(new Request(URL))),
    );

    expect(responses.every((response) => response.status === 200)).toBe(true);
    expect(query).toHaveBeenCalledTimes(2);
  });
});

describe("проверка токена диагностики", () => {
  it("принимает верный Bearer-токен", () => {
    expect(isDiagnosticsAuthorized(`Bearer ${TOKEN}`, { [DB_CHECK_TOKEN_ENV]: TOKEN })).toBe(true);
    expect(isDiagnosticsAuthorized(`bearer ${TOKEN}`, { [DB_CHECK_TOKEN_ENV]: TOKEN })).toBe(true);
  });

  it("отклоняет неверный токен, другой регистр и другую схему", () => {
    const env = { [DB_CHECK_TOKEN_ENV]: TOKEN };

    expect(isDiagnosticsAuthorized(`Bearer ${TOKEN}x`, env)).toBe(false);
    expect(isDiagnosticsAuthorized(`Bearer ${TOKEN.slice(0, -1)}`, env)).toBe(false);
    expect(isDiagnosticsAuthorized(`Basic ${TOKEN}`, env)).toBe(false);
    expect(isDiagnosticsAuthorized(TOKEN, env)).toBe(false);
    expect(isDiagnosticsAuthorized(null, env)).toBe(false);
  });

  it("полностью отключается без DB_CHECK_TOKEN", () => {
    expect(isDiagnosticsAuthorized(`Bearer ${TOKEN}`, {})).toBe(false);
    expect(isDiagnosticsAuthorized(`Bearer ${TOKEN}`, { [DB_CHECK_TOKEN_ENV]: "   " })).toBe(false);
  });
});

describe("GET /api/db-check", () => {
  it("публично отдаёт только ok и checkedAt с кодом 200", async () => {
    healthyPool();

    const response = await GET(new Request(URL));
    const body = await response.json() as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(Object.keys(body).sort()).toEqual(["checkedAt", "ok"]);
    expect(body.ok).toBe(true);
    expect(typeof body.checkedAt).toBe("string");
  });

  it("публично отдаёт 503 без подробностей при недоступной базе", async () => {
    brokenPool();

    const response = await GET(new Request(URL));
    const body = await response.json() as Record<string, unknown>;

    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(Object.keys(body).sort()).toEqual(["checkedAt", "ok"]);
    expect(body.ok).toBe(false);
  });

  it("по верному токену возвращает подробности пробы", async () => {
    vi.stubEnv(DB_CHECK_TOKEN_ENV, TOKEN);
    healthyPool();

    const response = await GET(authorizedRequest());
    const body = await response.json() as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      ok: true,
      stale: false,
      checks: { database: true, catalogVersion15: true },
    });
    expect(body.error).toBeUndefined();
  });

  it("по верному токену объясняет недоступную базу кодом, а не текстом драйвера", async () => {
    vi.stubEnv(DB_CHECK_TOKEN_ENV, TOKEN);
    brokenPool();

    const response = await GET(authorizedRequest());
    const raw = await response.text();

    expect(response.status).toBe(503);
    expect(JSON.parse(raw)).toMatchObject({
      ok: false,
      checks: { database: false, catalogVersion15: false },
      error: "database_unreachable",
    });
    for (const leak of ["ECONNREFUSED", "10.0.0.5", "production", "hunter2", "at "]) {
      expect(raw).not.toContain(leak);
    }
  });

  it("не раскрывает подробности при неверном токене", async () => {
    vi.stubEnv(DB_CHECK_TOKEN_ENV, TOKEN);
    healthyPool();

    const response = await GET(authorizedRequest("wrong-token"));
    const body = await response.json() as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(Object.keys(body).sort()).toEqual(["checkedAt", "ok"]);
  });

  it("отключает подробности, если DB_CHECK_TOKEN не задан", async () => {
    healthyPool();

    const response = await GET(authorizedRequest());
    const body = await response.json() as Record<string, unknown>;

    expect(Object.keys(body).sort()).toEqual(["checkedAt", "ok"]);
  });

  it("сообщает об отсутствии каталога через код ошибки", async () => {
    vi.stubEnv(DB_CHECK_TOKEN_ENV, TOKEN);
    const query = vi.fn<PoolQuery>(async (sql: string) =>
      sql.includes("catalog_releases") ? { rows: [{ found: false }] } : { rows: [{ result: 1 }] },
    );
    vi.mocked(getPool).mockReturnValue({ query } as never);

    const response = await GET(authorizedRequest());

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      ok: false,
      checks: { database: true, catalogVersion15: false },
      error: "catalog_version_missing",
    });
  });
});
