import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { register } from "../../instrumentation";
import { EnvironmentConfigurationError } from "../../lib/config/environment";

/**
 * Тесты `instrumentation.ts`.
 *
 * Next.js собирает этот файл и для Edge Runtime, где `process.exit` и
 * `process.exitCode` недоступны. Turbopack предупреждает о них даже при
 * рантайм-проверке `NEXT_RUNTIME`, поэтому серверный код вынесен в
 * `lib/config/startup.ts`, а в `instrumentation.ts` Node.js-API быть не должно.
 */

const repositoryRoot = join(__dirname, "../..");

const CONFIGURATION_VARIABLES = [
  "APP_ORIGIN",
  "TELEGRAM_BOT_TOKEN",
  "PGHOST",
  "PGPORT",
  "PGDATABASE",
  "PGUSER",
  "PGPASSWORD",
  "TRUSTED_PROXY_IP_HEADER",
  "STRICT_ENV_CHECK",
] as const;

function clearConfiguration(): void {
  for (const name of CONFIGURATION_VARIABLES) delete process.env[name];
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  process.exitCode = 0;
});

describe("instrumentation.ts и Edge Runtime", () => {
  it("не содержит Node.js-API, на которые ругается Turbopack", () => {
    const source = readFileSync(join(repositoryRoot, "instrumentation.ts"), "utf8")
      // Комментарии не участвуют в Edge-сборке, но и в них не должно быть
      // повода для предупреждения.
      .replaceAll(/\/\*[\s\S]*?\*\//g, "")
      .replaceAll(/\/\/.*$/gm, "");

    expect(source).not.toMatch(/process\.exit\b/);
    expect(source).not.toMatch(/process\.exitCode\b/);
    // Серверная логика подключается только динамическим импортом внутри
    // проверки NEXT_RUNTIME, иначе она попадёт в Edge-сборку.
    expect(source).toContain('await import("./lib/config/startup")');
    expect(source).not.toMatch(/^import\s+\{[^}]*\}\s+from\s+"\.\/lib\/config\/startup"/m);
  });

  it("в Edge Runtime ничего не проверяет и не завершает процесс", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const exit = vi.fn();

    // Конфигурация заведомо неверная: в Node.js-рантайме это привело бы к падению.
    clearConfiguration();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("STRICT_ENV_CHECK", "1");
    vi.stubEnv("NEXT_RUNTIME", "edge");

    await expect(register({ exit })).resolves.toBeUndefined();

    expect(exit).not.toHaveBeenCalled();
    expect(errorLog).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(0);
  });

  it("в Edge Runtime не обращается к переменным окружения приложения", async () => {
    vi.stubEnv("NEXT_RUNTIME", "edge");
    vi.stubEnv("APP_ORIGIN", "не-url");
    vi.stubEnv("PGPORT", "не-число");

    await expect(register()).resolves.toBeUndefined();
  });
});

describe("instrumentation.ts и Node.js-рантайм", () => {
  it("передаёт управление серверным проверкам", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const exit = vi.fn();

    clearConfiguration();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("STRICT_ENV_CHECK", "1");
    vi.stubEnv("NEXT_RUNTIME", "nodejs");

    await expect(register({ exit })).rejects.toThrow(EnvironmentConfigurationError);
    expect(exit).toHaveBeenCalledWith(1);
    expect(errorLog).toHaveBeenCalledOnce();
    expect(process.exitCode).toBe(1);
  });

  it("не завершает процесс без строгого режима", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const exit = vi.fn();

    clearConfiguration();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_RUNTIME", "nodejs");

    await expect(register({ exit })).resolves.toBeUndefined();
    expect(exit).not.toHaveBeenCalled();
  });
});
