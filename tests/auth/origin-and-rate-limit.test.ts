import { afterEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
vi.mock("server-only", () => ({}));
import { hasTrustedOrigin } from "@/lib/auth/origin";
import { checkAuthRateLimit } from "@/lib/auth/rate-limit";
import { resetRateLimitWarningTimestamps } from "@/lib/rate-limit/warnings";

describe("authentication request origin validation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("accepts only the configured origin and rejects missing or different origins", () => {
    vi.stubEnv("APP_ORIGIN", "https://game.example");
    vi.stubEnv("NODE_ENV", "production");

    expect(hasTrustedOrigin(new Request("https://game.example/api/auth/logout", {
      method: "POST",
      headers: { origin: "https://game.example" },
    }))).toBe(true);
    expect(hasTrustedOrigin(new Request("https://game.example/api/auth/logout", {
      method: "POST",
      headers: { origin: "https://attacker.example" },
    }))).toBe(false);
    expect(hasTrustedOrigin(new Request("https://game.example/api/auth/logout", {
      method: "POST",
      headers: { origin: "https://dev-tunnel.example" },
    }))).toBe(false);
    expect(hasTrustedOrigin(new Request("https://game.example/api/auth/logout", {
      method: "POST",
    }))).toBe(false);
  });

  it("accepts localhost and the configured development origin", () => {
    vi.stubEnv("APP_ORIGIN", "http://localhost:3000");
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("ALLOWED_DEV_ORIGINS", "https://dev-tunnel.example");

    expect(hasTrustedOrigin(new Request("http://localhost:3000/api/auth/telegram", {
      method: "POST",
      headers: { origin: "http://localhost:3000" },
    }))).toBe(true);
    expect(hasTrustedOrigin(new Request("https://dev-tunnel.example/api/auth/telegram", {
      method: "POST",
      headers: { origin: "https://dev-tunnel.example" },
    }))).toBe(true);
    expect(hasTrustedOrigin(new Request("https://dev-tunnel.example/api/auth/telegram", {
      method: "POST",
      headers: { origin: "https://attacker.example" },
    }))).toBe(false);
  });

  it("allows only localhost in development when ALLOWED_DEV_ORIGINS is not set", () => {
    vi.stubEnv("NODE_ENV", "development");
    delete process.env.APP_ORIGIN;

    expect(hasTrustedOrigin(new Request("http://localhost:3000/api/auth/telegram", {
      method: "POST",
      headers: { origin: "http://localhost:3000" },
    }))).toBe(true);
    expect(hasTrustedOrigin(new Request("https://dev-tunnel.example/api/auth/telegram", {
      method: "POST",
      headers: { origin: "https://dev-tunnel.example" },
    }))).toBe(false);
  });

  it("accepts every origin from a comma separated ALLOWED_DEV_ORIGINS list", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("ALLOWED_DEV_ORIGINS", " https://dev-tunnel.example , http://192.168.1.10:3000 ");

    for (const origin of ["http://localhost:3000", "https://dev-tunnel.example", "http://192.168.1.10:3000"]) {
      expect(hasTrustedOrigin(new Request(`${origin}/api/auth/telegram`, {
        method: "POST",
        headers: { origin },
      }))).toBe(true);
    }
    expect(hasTrustedOrigin(new Request("https://other.example/api/auth/telegram", {
      method: "POST",
      headers: { origin: "https://other.example" },
    }))).toBe(false);
  });

  it("ignores invalid and wildcard ALLOWED_DEV_ORIGINS values", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("ALLOWED_DEV_ORIGINS", "https://*.example.com, not-a-url, ftp://files.example, https://dev-tunnel.example/path");

    expect(hasTrustedOrigin(new Request("https://any.example/api/auth/telegram", {
      method: "POST",
      headers: { origin: "https://any.example" },
    }))).toBe(false);
    // Ни одного корректного значения — работает значение по умолчанию.
    expect(hasTrustedOrigin(new Request("http://localhost:3000/api/auth/telegram", {
      method: "POST",
      headers: { origin: "http://localhost:3000" },
    }))).toBe(true);
  });

  it("ignores development origins in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_ORIGIN", "https://game.example");
    vi.stubEnv("ALLOWED_DEV_ORIGINS", "https://dev-tunnel.example");

    expect(hasTrustedOrigin(new Request("https://game.example/api/auth/logout", {
      method: "POST",
      headers: { origin: "https://game.example" },
    }))).toBe(true);
    expect(hasTrustedOrigin(new Request("https://dev-tunnel.example/api/auth/logout", {
      method: "POST",
      headers: { origin: "https://dev-tunnel.example" },
    }))).toBe(false);
    expect(hasTrustedOrigin(new Request("http://localhost:3000/api/auth/logout", {
      method: "POST",
      headers: { origin: "http://localhost:3000" },
    }))).toBe(false);
  });
});

describe("PostgreSQL-backed authentication rate limit", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
    vi.restoreAllMocks();
    resetRateLimitWarningTimestamps();
  });

  it("uses an HMAC of the client address and returns the database window limit", async () => {
    vi.stubEnv("TRUSTED_PROXY_IP_HEADER", "x-real-ip");
    const now = Date.now();
    const windowEnd = new Date(now + 600_000);
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [{ request_count: 20, window_ends_at: windowEnd }] })
      .mockResolvedValueOnce({ rows: [{ request_count: 21, window_ends_at: windowEnd }] });
    const pool = { query } as never;
    const request = new Request("http://localhost/api/auth/telegram", {
      headers: { "x-real-ip": "198.51.100.27" },
    });
    const secret = "test-hmac-secret";

    expect(await checkAuthRateLimit(pool, request, secret)).toEqual({ allowed: true });
    expect(await checkAuthRateLimit(pool, request, secret)).toEqual({
      allowed: false,
      retryAfterSeconds: expect.any(Number),
    });

    const expectedKeyHash = createHmac("sha256", secret)
      .update("telegram-auth-rate-limit:client-ip:198.51.100.27")
      .digest();
    expect(query.mock.calls[0][1]).toEqual([expectedKeyHash, 600, 20]);
    expect(query.mock.calls[0][0]).toContain("ON CONFLICT (key_hash) DO UPDATE");
  });

  it("uses different database keys for different client addresses", async () => {
    vi.stubEnv("TRUSTED_PROXY_IP_HEADER", "x-real-ip");
    const query = vi.fn().mockResolvedValue({
      rows: [{ request_count: 1, window_ends_at: new Date(Date.now() + 600_000) }],
    });
    const pool = { query } as never;
    const first = new Request("http://localhost", { headers: { "x-real-ip": "198.51.100.31" } });
    const second = new Request("http://localhost", { headers: { "x-real-ip": "198.51.100.32" } });

    await checkAuthRateLimit(pool, first, "test-secret");
    await checkAuthRateLimit(pool, second, "test-secret");

    expect(query.mock.calls[0][1]?.[0]).not.toEqual(query.mock.calls[1][1]?.[0]);
  });

  it("does not create a shared bucket when the trusted IP is unavailable", async () => {
    vi.stubEnv("TRUSTED_PROXY_IP_HEADER", "");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const query = vi.fn();
    const pool = { query } as never;
    const request = new Request("http://localhost", {
      headers: { "x-real-ip": "198.51.100.1", "x-forwarded-for": "203.0.113.8" },
    });

    expect(await checkAuthRateLimit(pool, request, "test-secret")).toEqual({ allowed: true });
    expect(await checkAuthRateLimit(pool, request, "test-secret")).toEqual({ allowed: true });

    expect(query).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledOnce();
    const message = String(warn.mock.calls[0][0]);
    expect(message).toContain("per-Telegram-ID limit");
    expect(message).not.toContain("198.51.100.1");
    expect(message).not.toContain("203.0.113.8");
  });

  it("logs the missing trusted IP warning at most once in 60 seconds", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-19T00:00:00.000Z"));
    vi.stubEnv("TRUSTED_PROXY_IP_HEADER", "");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const pool = { query: vi.fn() } as never;
    const request = new Request("http://localhost");

    await checkAuthRateLimit(pool, request, "test-secret");
    vi.setSystemTime(new Date("2026-12-19T00:00:30.000Z"));
    await checkAuthRateLimit(pool, request, "test-secret");
    expect(warn).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date("2026-12-19T00:01:30.000Z"));
    await checkAuthRateLimit(pool, request, "test-secret");
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("keeps the per-Telegram-ID bucket without a trusted IP", async () => {
    vi.stubEnv("TRUSTED_PROXY_IP_HEADER", "");
    const query = vi.fn().mockResolvedValue({
      rows: [{ request_count: 1, window_ends_at: new Date(Date.now() + 600_000) }],
    });
    const request = new Request("http://localhost");

    expect(await checkAuthRateLimit({ query } as never, request, "test-secret", "123456789"))
      .toEqual({ allowed: true });
    expect(query).toHaveBeenCalledOnce();
    expect(query.mock.calls[0][1]).toEqual([
      createHmac("sha256", "test-secret").update("telegram-auth-rate-limit:telegram-id:123456789").digest(),
      600,
      20,
    ]);
  });

  it("uses only a valid configured proxy address and supports a confirmed Telegram ID bucket", async () => {
    vi.stubEnv("TRUSTED_PROXY_IP_HEADER", "x-forwarded-for");
    const query = vi.fn().mockResolvedValue({
      rows: [{ request_count: 1, window_ends_at: new Date(Date.now() + 600_000) }],
    });
    const request = new Request("http://localhost", {
      headers: { "x-forwarded-for": "192.0.2.1, 198.51.100.27" },
    });

    await checkAuthRateLimit({ query } as never, request, "test-secret", "123456789");
    expect(query.mock.calls[0][1]?.[0]).toEqual(createHmac("sha256", "test-secret")
      .update("telegram-auth-rate-limit:telegram-id:123456789")
      .digest());
  });

  it("ignores non-selected spoofed headers and never sends the raw IP to PostgreSQL", async () => {
    vi.stubEnv("TRUSTED_PROXY_IP_HEADER", "x-real-ip");
    const query = vi.fn().mockResolvedValue({
      rows: [{ request_count: 1, window_ends_at: new Date(Date.now() + 600_000) }],
    });
    const request = new Request("http://localhost", {
      headers: { "x-real-ip": "198.51.100.27", "x-forwarded-for": "203.0.113.99" },
    });

    await checkAuthRateLimit({ query } as never, request, "test-secret");
    expect(query.mock.calls[0][1]?.[0]).toEqual(createHmac("sha256", "test-secret")
      .update("telegram-auth-rate-limit:client-ip:198.51.100.27")
      .digest());
    expect(query.mock.calls[0][1]).not.toContain("198.51.100.27");
    expect(query.mock.calls[0][1]).not.toContain("203.0.113.99");
  });

  it("rechecks staleness during cleanup after selecting candidates", async () => {
    vi.stubEnv("TRUSTED_PROXY_IP_HEADER", "x-real-ip");
    (globalThis as typeof globalThis & { authRateLimitCleanupCounter?: number }).authRateLimitCleanupCounter = 0;
    const query = vi.fn(async (sql: string) => sql.includes("INSERT INTO public.auth_rate_limits")
      ? { rows: [{ request_count: 1, window_ends_at: new Date(Date.now() + 600_000) }] }
      : { rows: [] });
    const pool = { query } as never;
    const request = new Request("http://localhost", { headers: { "x-real-ip": "198.51.100.60" } });

    for (let i = 0; i < 100; i += 1) await checkAuthRateLimit(pool, request, "cleanup-test");

    expect(query).toHaveBeenCalledTimes(101);
    expect(query.mock.calls[100][0]).toContain("limits.window_started_at < now() - interval '1 day'");
  });
});
