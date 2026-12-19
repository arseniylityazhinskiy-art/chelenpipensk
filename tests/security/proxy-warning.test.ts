import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SUPPORTED_PROXY_IP_HEADERS,
  getTrustedProxyIpHeader,
  proxyConfigurationWarning,
  warnAboutProxyConfiguration,
} from "@/lib/rate-limit/proxy";
import { RATE_LIMIT_WARNING_INTERVAL_MS, resetRateLimitWarningTimestamps } from "@/lib/rate-limit/warnings";

function env(values: Record<string, string>): NodeJS.ProcessEnv {
  return values as NodeJS.ProcessEnv;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  resetRateLimitWarningTimestamps();
});

describe("разбор TRUSTED_PROXY_IP_HEADER", () => {
  it("принимает только поддерживаемые заголовки", () => {
    expect(SUPPORTED_PROXY_IP_HEADERS).toEqual(["x-real-ip", "x-forwarded-for"]);
    expect(getTrustedProxyIpHeader(env({ TRUSTED_PROXY_IP_HEADER: "x-real-ip" }))).toBe("x-real-ip");
    expect(getTrustedProxyIpHeader(env({ TRUSTED_PROXY_IP_HEADER: " X-Forwarded-For " }))).toBe("x-forwarded-for");
  });

  it("возвращает null для пустого и неподдерживаемого значения", () => {
    expect(getTrustedProxyIpHeader(env({}))).toBeNull();
    expect(getTrustedProxyIpHeader(env({ TRUSTED_PROXY_IP_HEADER: "" }))).toBeNull();
    expect(getTrustedProxyIpHeader(env({ TRUSTED_PROXY_IP_HEADER: "   " }))).toBeNull();
    expect(getTrustedProxyIpHeader(env({ TRUSTED_PROXY_IP_HEADER: "x-client-ip" }))).toBeNull();
    expect(getTrustedProxyIpHeader(env({ TRUSTED_PROXY_IP_HEADER: "x-real-ip, x-forwarded-for" }))).toBeNull();
  });
});

describe("предупреждение о конфигурации прокси", () => {
  it("молчит при корректной настройке", () => {
    expect(proxyConfigurationWarning(env({ TRUSTED_PROXY_IP_HEADER: "x-real-ip" }))).toBeNull();
    expect(warnAboutProxyConfiguration(env({ NODE_ENV: "production", TRUSTED_PROXY_IP_HEADER: "x-real-ip" }))).toBe(false);
  });

  it("объясняет отсутствие переменной", () => {
    const warning = proxyConfigurationWarning(env({ NODE_ENV: "production" }));

    expect(warning).toContain("TRUSTED_PROXY_IP_HEADER is not configured");
    expect(warning).toContain("per-Telegram-ID limit");
    expect(warning).toContain("trusted");
  });

  it("объясняет неподдерживаемое значение, не повторяя его в лог", () => {
    const warning = proxyConfigurationWarning(env({ NODE_ENV: "production", TRUSTED_PROXY_IP_HEADER: "x-client-ip" }));

    expect(warning).toContain("unsupported value");
    expect(warning).toContain("x-real-ip");
    expect(warning).not.toContain("x-client-ip");
  });

  it("предупреждает при старте production", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const now = Date.parse("2026-12-19T00:00:00.000Z");
    const production = env({ NODE_ENV: "production" });

    expect(warnAboutProxyConfiguration(production, now)).toBe(true);
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0][0])).toContain("TRUSTED_PROXY_IP_HEADER");

    // Не чаще раза в 60 секунд на процесс.
    expect(warnAboutProxyConfiguration(production, now + RATE_LIMIT_WARNING_INTERVAL_MS - 1)).toBe(false);
    expect(warn).toHaveBeenCalledOnce();
    expect(warnAboutProxyConfiguration(production, now + RATE_LIMIT_WARNING_INTERVAL_MS)).toBe(true);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("не предупреждает в development и не бросает исключений на пустом окружении", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(warnAboutProxyConfiguration(env({ NODE_ENV: "development" }))).toBe(false);
    expect(() => warnAboutProxyConfiguration(env({}))).not.toThrow();
    expect(warn).not.toHaveBeenCalled();
  });

  it("не роняет запуск production без переменной", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    delete process.env.TRUSTED_PROXY_IP_HEADER;
    // Обязательные переменные заданы, чтобы в логе было только сообщение о прокси
    // (сводку окружения проверяет tests/config/environment.test.ts).
    vi.stubEnv("APP_ORIGIN", "https://game.example");
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "1".repeat(40));
    vi.stubEnv("PGHOST", "127.0.0.1");
    vi.stubEnv("PGPORT", "5432");
    vi.stubEnv("PGDATABASE", "chelenpipensk");
    vi.stubEnv("PGUSER", "chelenpipensk_app");
    vi.stubEnv("PGPASSWORD", "password");

    const { register } = await import("../../instrumentation");

    await expect(register()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0][0])).toContain("TRUSTED_PROXY_IP_HEADER");
  });
});
