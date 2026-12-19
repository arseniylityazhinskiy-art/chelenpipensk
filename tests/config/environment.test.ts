import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EnvironmentConfigurationError,
  MIN_DB_CHECK_TOKEN_LENGTH,
  MIN_TELEGRAM_BOT_TOKEN_LENGTH,
  applyProductionEnvironmentPolicy,
  checkProductionEnvironment,
  formatEnvironmentReport,
  isStrictEnvironmentCheck,
} from "@/lib/config/environment";
import { resetRateLimitWarningTimestamps } from "@/lib/rate-limit/warnings";

const VALID_BOT_TOKEN = "123456789:" + "A".repeat(35);
const VALID_DB_CHECK_TOKEN = "d".repeat(32);

function validEnv(): Record<string, string> {
  return {
    NODE_ENV: "production",
    APP_ORIGIN: "https://game.example",
    TELEGRAM_BOT_TOKEN: VALID_BOT_TOKEN,
    PGHOST: "127.0.0.1",
    PGPORT: "5432",
    PGDATABASE: "chelenpipensk",
    PGUSER: "chelenpipensk_app",
    PGPASSWORD: "integration-password",
    TRUSTED_PROXY_IP_HEADER: "x-real-ip",
  };
}

function env(values: Record<string, string>): NodeJS.ProcessEnv {
  return values as unknown as NodeJS.ProcessEnv;
}

function issuesOf(result: { errors: { variable: string }[] }): string[] {
  return result.errors.map((issue) => issue.variable);
}

beforeEach(() => {
  resetRateLimitWarningTimestamps();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  resetRateLimitWarningTimestamps();
  process.exitCode = 0;
});

describe("checkProductionEnvironment: корректная конфигурация", () => {
  it("не находит проблем, когда всё задано", () => {
    const result = checkProductionEnvironment(env(validEnv()));

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it("принимает HTTPS-origin с портом и в любом регистре схемы", () => {
    const result = checkProductionEnvironment(env({
      ...validEnv(),
      APP_ORIGIN: "HTTPS://Game.Example:8443/",
    }));

    expect(result.ok).toBe(true);
  });
});

describe("checkProductionEnvironment: APP_ORIGIN", () => {
  it("требует переменную", () => {
    const values = validEnv();
    delete values.APP_ORIGIN;

    const result = checkProductionEnvironment(env(values));

    expect(result.ok).toBe(false);
    expect(issuesOf(result)).toEqual(["APP_ORIGIN"]);
  });

  it("отклоняет http, путь, параметры и мусор", () => {
    for (const origin of [
      "http://game.example",
      "https://game.example/path",
      "https://game.example?query=1",
      "https://game.example#hash",
      "https://*.example.com",
      "not-a-url",
      "https://user:pass@game.example",
    ]) {
      const result = checkProductionEnvironment(env({ ...validEnv(), APP_ORIGIN: origin }));

      expect(result.ok, origin).toBe(false);
      expect(issuesOf(result), origin).toEqual(["APP_ORIGIN"]);
    }
  });
});

describe("checkProductionEnvironment: TELEGRAM_BOT_TOKEN", () => {
  it("требует переменную", () => {
    const values = validEnv();
    delete values.TELEGRAM_BOT_TOKEN;

    expect(issuesOf(checkProductionEnvironment(env(values)))).toEqual(["TELEGRAM_BOT_TOKEN"]);
  });

  it("требует минимальную длину", () => {
    const shortest = "t".repeat(MIN_TELEGRAM_BOT_TOKEN_LENGTH);

    expect(checkProductionEnvironment(env({ ...validEnv(), TELEGRAM_BOT_TOKEN: shortest })).ok).toBe(true);
    expect(issuesOf(checkProductionEnvironment(env({
      ...validEnv(),
      TELEGRAM_BOT_TOKEN: "t".repeat(MIN_TELEGRAM_BOT_TOKEN_LENGTH - 1),
    })))).toEqual(["TELEGRAM_BOT_TOKEN"]);
    expect(issuesOf(checkProductionEnvironment(env({ ...validEnv(), TELEGRAM_BOT_TOKEN: "   " }))))
      .toEqual(["TELEGRAM_BOT_TOKEN"]);
  });
});

describe("checkProductionEnvironment: PostgreSQL", () => {
  it("перечисляет все отсутствующие PG-переменные", () => {
    const result = checkProductionEnvironment(env({ NODE_ENV: "production" }));

    expect(issuesOf(result)).toEqual([
      "APP_ORIGIN",
      "TELEGRAM_BOT_TOKEN",
      "PGHOST",
      "PGPORT",
      "PGDATABASE",
      "PGUSER",
      "PGPASSWORD",
    ]);
  });

  it("проверяет каждую переменную отдельно", () => {
    for (const name of ["PGHOST", "PGPORT", "PGDATABASE", "PGUSER", "PGPASSWORD"] as const) {
      const values = validEnv();
      delete values[name];

      const result = checkProductionEnvironment(env(values));

      expect(issuesOf(result), name).toEqual([name]);
      expect(result.ok, name).toBe(false);
    }
  });

  it("отклоняет некорректный порт", () => {
    for (const port of ["0", "70000", "abc", "5432.5", "-1"]) {
      const result = checkProductionEnvironment(env({ ...validEnv(), PGPORT: port }));

      expect(issuesOf(result), port).toEqual(["PGPORT"]);
    }

    expect(checkProductionEnvironment(env({ ...validEnv(), PGPORT: "1" })).ok).toBe(true);
    expect(checkProductionEnvironment(env({ ...validEnv(), PGPORT: "65535" })).ok).toBe(true);
  });

  it("отклоняет значения с пробельными символами", () => {
    for (const name of ["PGHOST", "PGDATABASE", "PGUSER"] as const) {
      const result = checkProductionEnvironment(env({ ...validEnv(), [name]: "bad host" }));

      expect(issuesOf(result), name).toEqual([name]);
    }
  });
});

describe("checkProductionEnvironment: необязательные переменные", () => {
  it("предупреждает о неподдерживаемом TRUSTED_PROXY_IP_HEADER", () => {
    const result = checkProductionEnvironment(env({
      ...validEnv(),
      TRUSTED_PROXY_IP_HEADER: "cf-connecting-ip",
    }));

    expect(result.ok).toBe(true);
    expect(result.warnings.map((issue) => issue.variable)).toEqual(["TRUSTED_PROXY_IP_HEADER"]);
    expect(result.warnings[0].kind).toBe("warning");
  });

  it("не придирается к отсутствующему или корректному TRUSTED_PROXY_IP_HEADER", () => {
    const withoutHeader = validEnv();
    delete withoutHeader.TRUSTED_PROXY_IP_HEADER;

    expect(checkProductionEnvironment(env(withoutHeader)).warnings).toEqual([]);
    expect(checkProductionEnvironment(env({ ...validEnv(), TRUSTED_PROXY_IP_HEADER: "X-Forwarded-For" })).warnings)
      .toEqual([]);
  });

  it("предупреждает о коротком DB_CHECK_TOKEN, но принимает длинный", () => {
    const short = checkProductionEnvironment(env({ ...validEnv(), DB_CHECK_TOKEN: "d".repeat(MIN_DB_CHECK_TOKEN_LENGTH - 1) }));
    expect(short.ok).toBe(true);
    expect(short.warnings.map((issue) => issue.variable)).toEqual(["DB_CHECK_TOKEN"]);

    expect(checkProductionEnvironment(env({ ...validEnv(), DB_CHECK_TOKEN: VALID_DB_CHECK_TOKEN })).warnings)
      .toEqual([]);
    expect(checkProductionEnvironment(env(validEnv())).warnings).toEqual([]);
  });

  it("предупреждает, что ALLOWED_DEV_ORIGINS в production игнорируется", () => {
    const result = checkProductionEnvironment(env({ ...validEnv(), ALLOWED_DEV_ORIGINS: "https://dev-tunnel.example" }));

    expect(result.ok).toBe(true);
    expect(result.warnings.map((issue) => issue.variable)).toEqual(["ALLOWED_DEV_ORIGINS"]);
  });
});

describe("диагностика не раскрывает значения", () => {
  it("перечисляет имена и проблемы, но не значения", () => {
    const secrets = {
      ...validEnv(),
      APP_ORIGIN: "http://secret-origin.example",
      TELEGRAM_BOT_TOKEN: "SECRET-BOT-TOKEN-VALUE-0123456789-ABCDEFGHIJ",
      PGPASSWORD: "SECRET-DB-PASSWORD",
      PGDATABASE: "secret db name",
      DB_CHECK_TOKEN: "short-secret",
      TRUSTED_PROXY_IP_HEADER: "x-secret-header",
    };

    const result = checkProductionEnvironment(env(secrets));
    const report = formatEnvironmentReport(result);

    for (const name of ["APP_ORIGIN", "PGDATABASE", "DB_CHECK_TOKEN", "TRUSTED_PROXY_IP_HEADER"]) {
      expect(report).toContain(name);
    }
    for (const value of [
      "secret-origin.example",
      "SECRET-BOT-TOKEN-VALUE",
      "SECRET-DB-PASSWORD",
      "secret db name",
      "short-secret",
      "x-secret-header",
    ]) {
      expect(report).not.toContain(value);
    }
  });

  it("исключение строгого режима тоже без значений", () => {
    const error = new EnvironmentConfigurationError([
      { variable: "PGPASSWORD", problem: "не задана", kind: "error" },
    ]);

    expect(error.message).toContain("PGPASSWORD");
    expect(error.message).toContain("STRICT_ENV_CHECK=1");
    expect(error.issues).toHaveLength(1);
  });
});

describe("applyProductionEnvironmentPolicy", () => {
  it("ничего не делает вне production", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = applyProductionEnvironmentPolicy(env({ NODE_ENV: "development" }));

    expect(result.ok).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  it("молчит при корректной production-конфигурации", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = applyProductionEnvironmentPolicy(env(validEnv()));

    expect(result.ok).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  it("предупреждает без строгого режима и не мешает запуску", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(() => applyProductionEnvironmentPolicy(env({ NODE_ENV: "production" }))).not.toThrow();
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0][0])).toContain("APP_ORIGIN");
  });

  it("не дублирует предупреждение о TRUSTED_PROXY_IP_HEADER", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    applyProductionEnvironmentPolicy(env({
      ...validEnv(),
      APP_ORIGIN: "",
      TRUSTED_PROXY_IP_HEADER: "cf-connecting-ip",
    }));

    expect(warn).toHaveBeenCalledOnce();
    const message = String(warn.mock.calls[0][0]);
    expect(message).toContain("APP_ORIGIN");
    expect(message).not.toContain("TRUSTED_PROXY_IP_HEADER");
  });

  it("ограничивает повторные предупреждения троттлингом", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const now = Date.parse("2026-12-19T00:00:00.000Z");

    applyProductionEnvironmentPolicy(env({ NODE_ENV: "production" }), now);
    applyProductionEnvironmentPolicy(env({ NODE_ENV: "production" }), now + 1_000);

    expect(warn).toHaveBeenCalledOnce();
  });

  it("в строгом режиме останавливает запуск при ошибках", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(() => applyProductionEnvironmentPolicy(env({
      NODE_ENV: "production",
      STRICT_ENV_CHECK: "1",
      APP_ORIGIN: "https://game.example",
    }))).toThrow(EnvironmentConfigurationError);

    expect(warn).not.toHaveBeenCalled();
  });

  it("в строгом режиме не падает из-за предупреждений необязательных переменных", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = applyProductionEnvironmentPolicy(env({
      ...validEnv(),
      STRICT_ENV_CHECK: "1",
      DB_CHECK_TOKEN: "short",
    }));

    expect(result.ok).toBe(true);
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0][0])).toContain("DB_CHECK_TOKEN");
  });

  it("распознаёт строгий режим только по значению 1", () => {
    expect(isStrictEnvironmentCheck(env({ STRICT_ENV_CHECK: "1" }))).toBe(true);
    expect(isStrictEnvironmentCheck(env({ STRICT_ENV_CHECK: "true" }))).toBe(false);
    expect(isStrictEnvironmentCheck(env({}))).toBe(false);
  });
});

describe("запуск сервера", () => {
  it("production без конфигурации стартует с предупреждением", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    for (const name of ["APP_ORIGIN", "TELEGRAM_BOT_TOKEN", "PGHOST", "PGPORT", "PGDATABASE", "PGUSER", "PGPASSWORD", "STRICT_ENV_CHECK"]) {
      delete process.env[name];
    }

    const { register } = await import("../../instrumentation");

    await expect(register()).resolves.toBeUndefined();
    expect(warn.mock.calls.some(([message]) => String(message).includes("APP_ORIGIN"))).toBe(true);
  });

  it("production в строгом режиме не стартует при ошибках", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("STRICT_ENV_CHECK", "1");
    delete process.env.APP_ORIGIN;
    const exit = vi.fn();

    const { register } = await import("../../instrumentation");

    await expect(register({ exit })).rejects.toThrow(EnvironmentConfigurationError);
    expect(exit).toHaveBeenCalledWith(1);
    expect(process.exitCode).toBe(1);
    expect(errorLog).toHaveBeenCalledOnce();
    expect(String(errorLog.mock.calls[0][0])).toContain("APP_ORIGIN");
    process.exitCode = 0;
  });

  it("production без строгого режима не завершает процесс", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    delete process.env.STRICT_ENV_CHECK;
    const exit = vi.fn();

    const { register } = await import("../../instrumentation");

    await expect(register({ exit })).resolves.toBeUndefined();
    expect(exit).not.toHaveBeenCalled();
  });
});
