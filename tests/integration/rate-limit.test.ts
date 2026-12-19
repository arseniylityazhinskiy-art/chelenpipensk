import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "@/lib/db";
import { checkAuthRateLimit } from "@/lib/auth/rate-limit";

const SECRET = "integration-test-secret";
const IP_HEADER = "x-real-ip";
let previousHeaderSetting: string | undefined;

beforeAll(() => {
  previousHeaderSetting = process.env.TRUSTED_PROXY_IP_HEADER;
  process.env.TRUSTED_PROXY_IP_HEADER = IP_HEADER;
});

afterAll(() => {
  if (previousHeaderSetting === undefined) delete process.env.TRUSTED_PROXY_IP_HEADER;
  else process.env.TRUSTED_PROXY_IP_HEADER = previousHeaderSetting;
});

function requestFrom(ip: string): Request {
  return new Request("http://localhost/api/auth/telegram", {
    method: "POST",
    headers: { [IP_HEADER]: ip },
  });
}

function keyFor(ip: string): Buffer {
  return createHmac("sha256", SECRET)
    .update(`telegram-auth-rate-limit:client-ip:${ip}`)
    .digest();
}

describe("rate limit авторизации на реальной базе", () => {
  it("пропускает 20 попыток за окно и отклоняет 21-ю", async () => {
    const pool = getPool();
    const ip = "198.51.100.10";

    for (let attempt = 1; attempt <= 20; attempt += 1) {
      expect(await checkAuthRateLimit(pool, requestFrom(ip), SECRET)).toEqual({ allowed: true });
    }

    const denied = await checkAuthRateLimit(pool, requestFrom(ip), SECRET);
    expect(denied.allowed).toBe(false);
    if (!denied.allowed) expect(denied.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it("не поднимает счётчик выше 21 и хранит ключ в виде HMAC", async () => {
    const pool = getPool();
    const ip = "198.51.100.11";

    for (let attempt = 0; attempt < 25; attempt += 1) {
      await checkAuthRateLimit(pool, requestFrom(ip), SECRET);
    }

    const stored = await pool.query<{ count: number }>(
      `SELECT request_count AS count FROM public.auth_rate_limits WHERE key_hash = $1`,
      [keyFor(ip)],
    );
    expect(Number(stored.rows[0]?.count)).toBe(21);

    const rawIpLeak = await pool.query(
      `SELECT 1 FROM public.auth_rate_limits WHERE encode(key_hash, 'escape') LIKE $1`,
      [`%${ip}%`],
    );
    expect(rawIpLeak.rowCount).toBe(0);
  });

  it("начинает окно заново после его истечения", async () => {
    const pool = getPool();
    const ip = "198.51.100.12";

    for (let attempt = 0; attempt < 21; attempt += 1) {
      await checkAuthRateLimit(pool, requestFrom(ip), SECRET);
    }
    expect((await checkAuthRateLimit(pool, requestFrom(ip), SECRET)).allowed).toBe(false);

    await pool.query(
      `UPDATE public.auth_rate_limits
          SET window_started_at = now() - interval '11 minutes'
        WHERE key_hash = $1`,
      [keyFor(ip)],
    );

    expect(await checkAuthRateLimit(pool, requestFrom(ip), SECRET)).toEqual({ allowed: true });

    const stored = await pool.query<{ count: number }>(
      `SELECT request_count AS count FROM public.auth_rate_limits WHERE key_hash = $1`,
      [keyFor(ip)],
    );
    expect(Number(stored.rows[0]?.count)).toBe(1);
  });

  it("ведёт независимые счётчики для разных адресов", async () => {
    const pool = getPool();
    const firstIp = "198.51.100.13";
    const secondIp = "198.51.100.14";

    expect(await checkAuthRateLimit(pool, requestFrom(firstIp), SECRET)).toEqual({ allowed: true });
    expect(await checkAuthRateLimit(pool, requestFrom(secondIp), SECRET)).toEqual({ allowed: true });

    for (const ip of [firstIp, secondIp]) {
      const stored = await pool.query<{ count: number }>(
        `SELECT request_count AS count FROM public.auth_rate_limits WHERE key_hash = $1`,
        [keyFor(ip)],
      );
      expect(Number(stored.rows[0]?.count)).toBe(1);
    }
  });
});
