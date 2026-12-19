import { createHmac, randomBytes } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "@/lib/db";
import { checkAuthRateLimit } from "@/lib/auth/rate-limit";
import { checkPackOpenRateLimit } from "@/lib/rate-limit/pack-open";
import { APP_ROLE } from "../../scripts/db/deploy";
import { assertSafeTestConfig } from "./harness/config";
import { countRows, createPlayer, getPackCount, setPackCount } from "./harness/fixtures";

const SECRET = randomBytes(24).toString("hex");
const PASSWORD = randomBytes(24).toString("hex");
const IP_HEADER = "x-real-ip";
const CLIENT_IP = "203.0.113.77";

let appPool: Pool;

beforeAll(async () => {
  const config = assertSafeTestConfig();

  // Пароль задаётся только для временной тестовой базы и не хранится в репозитории.
  await getPool().query(`ALTER ROLE ${APP_ROLE} WITH PASSWORD '${PASSWORD}'`);

  appPool = new Pool({
    host: config.host,
    port: config.port,
    database: config.database,
    user: APP_ROLE,
    password: PASSWORD,
    max: 2,
    connectionTimeoutMillis: 5_000,
  });
});

afterAll(async () => {
  await appPool?.end();
});

function hmac(input: string): Buffer {
  return createHmac("sha256", SECRET).update(input).digest();
}

function packOpenKey(playerId: string): Buffer {
  return hmac(`pack-open-rate-limit:player-id:${playerId}`);
}

describe("лимит открытия наборов на реальной базе", () => {
  it("пропускает 60 запросов, отклоняет 61-й и не трогает игровые данные", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);
    await setPackCount(pool, player.id, 5);

    for (let attempt = 1; attempt <= 60; attempt += 1) {
      expect(await checkPackOpenRateLimit(player.id, pool, SECRET)).toEqual({ allowed: true });
    }

    const denied = await checkPackOpenRateLimit(player.id, pool, SECRET);
    expect(denied.allowed).toBe(false);
    if (!denied.allowed) expect(denied.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    // Отказ не списывает наборы и не создаёт записей об открытии.
    expect(await getPackCount(pool, player.id)).toBe(5);
    expect(await countRows(pool, "pack_openings", player.id)).toBe(0);
    expect(await countRows(pool, "pack_transactions", player.id)).toBe(0);

    const stored = await pool.query<{ count: number }>(
      `SELECT request_count AS count FROM public.auth_rate_limits WHERE key_hash = $1`,
      [packOpenKey(player.id)],
    );
    expect(Number(stored.rows[0]?.count)).toBe(61);
  });

  it("не сохраняет сырые IP, Telegram ID и player.id", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);

    const previousHeader = process.env.TRUSTED_PROXY_IP_HEADER;
    process.env.TRUSTED_PROXY_IP_HEADER = IP_HEADER;
    try {
      await checkAuthRateLimit(
        pool,
        new Request("http://localhost/api/auth/telegram", { headers: { [IP_HEADER]: CLIENT_IP } }),
        SECRET,
      );
    } finally {
      if (previousHeader === undefined) delete process.env.TRUSTED_PROXY_IP_HEADER;
      else process.env.TRUSTED_PROXY_IP_HEADER = previousHeader;
    }

    await checkPackOpenRateLimit(player.id, pool, SECRET);
    await checkAuthRateLimit(pool, new Request("http://localhost"), SECRET, player.telegramId);

    for (const raw of [CLIENT_IP, player.telegramId, player.id]) {
      const leaked = await pool.query(
        `SELECT 1 FROM public.auth_rate_limits WHERE encode(key_hash, 'escape') LIKE $1`,
        [`%${raw}%`],
      );
      expect(leaked.rowCount, `сырое значение ${raw} не должно попадать в таблицу`).toBe(0);
    }
  });

  it("разделяет ключи pack-open и telegram-auth", async () => {
    const pool = getPool();
    const player = await createPlayer(pool);

    await checkPackOpenRateLimit(player.id, pool, SECRET);
    await checkAuthRateLimit(pool, new Request("http://localhost"), SECRET, player.telegramId);

    const packKey = packOpenKey(player.id);
    const authKey = hmac(`telegram-auth-rate-limit:telegram-id:${player.telegramId}`);
    expect(packKey.equals(authKey)).toBe(false);

    const rows = await pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM public.auth_rate_limits WHERE key_hash = ANY($1::bytea[])`,
      [[packKey, authKey]],
    );
    expect(rows.rows[0]?.count).toBe(2);
  });

  it("работает под ролью приложения chelenpipensk_app", async () => {
    const player = await createPlayer(getPool());

    for (let attempt = 1; attempt <= 60; attempt += 1) {
      expect((await checkPackOpenRateLimit(player.id, appPool, SECRET)).allowed).toBe(true);
    }

    const denied = await checkPackOpenRateLimit(player.id, appPool, SECRET);
    expect(denied.allowed).toBe(false);

    const stored = await appPool.query<{ count: number }>(
      `SELECT request_count AS count FROM public.auth_rate_limits WHERE key_hash = $1`,
      [packOpenKey(player.id)],
    );
    expect(Number(stored.rows[0]?.count)).toBe(61);
  });
});
