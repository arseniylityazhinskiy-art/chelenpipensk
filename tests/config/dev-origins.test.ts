import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_DEV_ORIGIN,
  MAX_DEV_ORIGINS,
  devOriginHosts,
  normalizeOrigin,
  parseAllowedDevOrigins,
} from "@/lib/config/dev-origins";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("parseAllowedDevOrigins", () => {
  it("по умолчанию разрешает только localhost", () => {
    expect(parseAllowedDevOrigins(undefined)).toEqual([DEFAULT_DEV_ORIGIN]);
    expect(parseAllowedDevOrigins("")).toEqual([DEFAULT_DEV_ORIGIN]);
    expect(parseAllowedDevOrigins("   ")).toEqual([DEFAULT_DEV_ORIGIN]);
  });

  it("приводит корректный origin к каноническому виду", () => {
    expect(parseAllowedDevOrigins("HTTPS://Dev-Tunnel.Example/")).toEqual([
      "https://dev-tunnel.example",
    ]);
    expect(parseAllowedDevOrigins("https://dev-tunnel.example:443")).toEqual([
      "https://dev-tunnel.example",
    ]);
  });

  it("разбирает несколько origins через запятую и убирает дубликаты", () => {
    expect(
      parseAllowedDevOrigins("https://dev-tunnel.example, http://192.168.1.10:3000 ,https://dev-tunnel.example/"),
    ).toEqual(["https://dev-tunnel.example", "http://192.168.1.10:3000"]);
  });

  it("отбрасывает некорректные значения и wildcard", () => {
    for (const invalid of [
      "https://*.example.com",
      "*",
      "not-a-url",
      "ftp://files.example",
      "https://dev-tunnel.example/path",
      "https://dev-tunnel.example?query=1",
      "https://dev-tunnel.example#hash",
      "https://user:pass@dev-tunnel.example",
      "http://",
    ]) {
      expect(normalizeOrigin(invalid)).toBeNull();
      expect(parseAllowedDevOrigins(invalid)).toEqual([DEFAULT_DEV_ORIGIN]);
    }
  });

  it("сохраняет корректные значения рядом с некорректными", () => {
    expect(parseAllowedDevOrigins("https://*.example.com, https://dev-tunnel.example, nope")).toEqual([
      "https://dev-tunnel.example",
    ]);
  });

  it("ограничивает длину списка", () => {
    const raw = Array.from({ length: MAX_DEV_ORIGINS + 5 }, (_, index) => `https://dev-${index}.example`).join(",");

    expect(parseAllowedDevOrigins(raw)).toHaveLength(MAX_DEV_ORIGINS);
  });
});

describe("devOriginHosts", () => {
  it("отдаёт хосты с портом и без него", () => {
    expect(devOriginHosts(undefined)).toEqual(["localhost:3000", "localhost"]);
    expect(devOriginHosts("https://dev-tunnel.example")).toEqual(["dev-tunnel.example"]);
    expect(devOriginHosts("http://192.168.1.10:3000")).toEqual(["192.168.1.10:3000", "192.168.1.10"]);
  });
});

describe("next.config allowedDevOrigins", () => {
  it("использует ту же конфигурацию, что проверка приложения", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("ALLOWED_DEV_ORIGINS", "https://dev-tunnel.example, http://192.168.1.10:3000");
    vi.resetModules();

    const config = (await import("../../next.config")).default;

    expect(config.allowedDevOrigins).toEqual(
      devOriginHosts("https://dev-tunnel.example, http://192.168.1.10:3000"),
    );
  });

  it("не задаёт dev origins в production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ALLOWED_DEV_ORIGINS", "https://dev-tunnel.example");
    vi.resetModules();

    const config = (await import("../../next.config")).default;

    expect(config.allowedDevOrigins).toBeUndefined();
  });
});
