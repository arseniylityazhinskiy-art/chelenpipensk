import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ getPool: vi.fn() }));

import {
  AUTH_RATE_LIMIT_POLICY,
  PACK_OPEN_RATE_LIMIT_POLICY,
  rateLimitKeyHash,
} from "@/lib/rate-limit/core";
import { checkPackOpenRateLimit, getRateLimitSecret } from "@/lib/rate-limit/pack-open";

const SECRET = "unit-test-rate-limit-secret";
const PLAYER_ID = "3f0c9a1e-5b7d-4c2a-9e8f-1a2b3c4d5e6f";

function env(values: Record<string, string>): NodeJS.ProcessEnv {
  return values as unknown as NodeJS.ProcessEnv;
}

function hmac(input: string): Buffer {
  return createHmac("sha256", SECRET).update(input).digest();
}

beforeEach(() => {
  (globalThis as typeof globalThis & { authRateLimitCleanupCounter?: number }).authRateLimitCleanupCounter = 0;
});

describe("политики лимитов", () => {
  it("сохраняет окна и пороги авторизации и открытия наборов", () => {
    expect(AUTH_RATE_LIMIT_POLICY).toEqual({ scope: "telegram-auth", windowSeconds: 600, maxRequests: 20 });
    expect(PACK_OPEN_RATE_LIMIT_POLICY).toEqual({ scope: "pack-open", windowSeconds: 600, maxRequests: 60 });
  });
});

describe("ключи rate limit", () => {
  it("сохраняет действующий формат ключей авторизации", () => {
    expect(rateLimitKeyHash(SECRET, AUTH_RATE_LIMIT_POLICY, "client-ip:198.51.100.27"))
      .toEqual(hmac("telegram-auth-rate-limit:client-ip:198.51.100.27"));
    expect(rateLimitKeyHash(SECRET, AUTH_RATE_LIMIT_POLICY, "telegram-id:123456789"))
      .toEqual(hmac("telegram-auth-rate-limit:telegram-id:123456789"));
  });

  it("выводит отдельный ключ для pack-open", () => {
    expect(rateLimitKeyHash(SECRET, PACK_OPEN_RATE_LIMIT_POLICY, `player-id:${PLAYER_ID}`))
      .toEqual(hmac(`pack-open-rate-limit:player-id:${PLAYER_ID}`));
  });

  it("не пересекает scope при одинаковом значении субъекта", () => {
    const authKey = rateLimitKeyHash(SECRET, AUTH_RATE_LIMIT_POLICY, "telegram-id:777");
    const packKey = rateLimitKeyHash(SECRET, PACK_OPEN_RATE_LIMIT_POLICY, "player-id:777");
    const packAsTelegram = rateLimitKeyHash(SECRET, AUTH_RATE_LIMIT_POLICY, "player-id:777");

    expect(authKey.equals(packKey)).toBe(false);
    expect(packKey.equals(packAsTelegram)).toBe(false);
  });

  it("зависит от секрета", () => {
    const withSecret = rateLimitKeyHash(SECRET, PACK_OPEN_RATE_LIMIT_POLICY, `player-id:${PLAYER_ID}`);
    const withOtherSecret = rateLimitKeyHash("other-secret", PACK_OPEN_RATE_LIMIT_POLICY, `player-id:${PLAYER_ID}`);
    const withAuthScope = rateLimitKeyHash(SECRET, AUTH_RATE_LIMIT_POLICY, `player-id:${PLAYER_ID}`);

    expect(withSecret.equals(withOtherSecret)).toBe(false);
    expect(withSecret.equals(withAuthScope)).toBe(false);
    // Ключ — 32 байта HMAC-SHA256, сырой идентификатор в него не встроен.
    expect(withSecret).toHaveLength(32);
    expect(withSecret.toString("utf8")).not.toContain(PLAYER_ID);
  });
});

describe("лимит открытия наборов", () => {
  it("использует серверный player.id, окно 600 с и порог 60", async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [{ request_count: 1, window_ends_at: new Date(Date.now() + 600_000) }],
    });

    expect(await checkPackOpenRateLimit(PLAYER_ID, { query } as never, SECRET)).toEqual({ allowed: true });

    expect(query).toHaveBeenCalledOnce();
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("INSERT INTO public.auth_rate_limits");
    expect(sql).toContain("ON CONFLICT (key_hash) DO UPDATE");
    expect(params[0]).toEqual(hmac(`pack-open-rate-limit:player-id:${PLAYER_ID}`));
    expect(params[1]).toBe(600);
    expect(params[2]).toBe(60);
    // Сырые идентификаторы в запрос не передаются.
    expect(JSON.stringify(params)).not.toContain(PLAYER_ID);
  });

  it("отклоняет запрос сверх лимита и считает Retry-After", async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [{ request_count: 61, window_ends_at: new Date(Date.now() + 120_000) }],
    });

    const decision = await checkPackOpenRateLimit(PLAYER_ID, { query } as never, SECRET);

    expect(decision.allowed).toBe(false);
    if (!decision.allowed) expect(decision.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it("ведёт независимые счётчики для разных игроков", async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [{ request_count: 1, window_ends_at: new Date(Date.now() + 600_000) }],
    });

    await checkPackOpenRateLimit(PLAYER_ID, { query } as never, SECRET);
    await checkPackOpenRateLimit("7d1e2f3a-4b5c-4d6e-8f90-0a1b2c3d4e5f", { query } as never, SECRET);

    expect((query.mock.calls[0][1] as unknown[])[0]).not.toEqual((query.mock.calls[1][1] as unknown[])[0]);
  });

  it("не работает без секрета", async () => {
    expect(getRateLimitSecret(env({}))).toBeNull();
    expect(getRateLimitSecret(env({ TELEGRAM_BOT_TOKEN: "  " }))).toBeNull();
    expect(getRateLimitSecret(env({ TELEGRAM_BOT_TOKEN: " token " }))).toBe("token");

    await expect(checkPackOpenRateLimit(PLAYER_ID, { query: vi.fn() } as never, null))
      .rejects.toThrow("Rate limit secret is not configured.");
  });
});
