import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Облачная PostgreSQL (Neon) требует TLS. Проверяем, что для этого не нужны
 * изменения в коде: `lib/db.ts` не задаёт `ssl` явно, поэтому драйвер `pg`
 * определяет режим TLS по переменной PGSSLMODE (см.
 * node_modules/pg/lib/connection-parameters.js).
 *
 * Тест не открывает соединений: проверяется разбор параметров подключения
 * тем же драйвером, который использует приложение.
 */

vi.mock("server-only", () => ({}));

import { closePool, getPool } from "../../lib/db";

const requireFromHere = createRequire(import.meta.url);

type ConnectionParameters = { ssl?: unknown };

const ConnectionParametersClass = requireFromHere("pg/lib/connection-parameters") as new (
  config: Record<string, unknown>,
) => ConnectionParameters;

const cloudConnection = {
  host: "ep-example-pooler.eu-central-1.aws.neon.tech",
  port: 5432,
  database: "chelenpipensk",
  user: "chelenpipensk_app",
  password: "не-настоящий-пароль",
};

function sslForMode(mode: string | undefined): unknown {
  if (mode === undefined) delete process.env.PGSSLMODE;
  else vi.stubEnv("PGSSLMODE", mode);

  // Ровно тот же набор параметров, который передаёт lib/db.ts (без ssl).
  return new ConnectionParametersClass(cloudConnection).ssl;
}

afterEach(async () => {
  await closePool();
  vi.unstubAllEnvs();
  delete process.env.PGSSLMODE;
});

describe("подключение к облачной PostgreSQL", () => {
  it("lib/db.ts не задаёт ssl явно, чтобы режим определялся PGSSLMODE", () => {
    const source = readFileSync(join(process.cwd(), "lib/db.ts"), "utf8");
    expect(source).not.toMatch(/\bssl\s*:/);
  });

  it("без PGSSLMODE TLS не включается (локальная база)", () => {
    expect(sslForMode(undefined)).toBeFalsy();
  });

  it("PGSSLMODE=require включает TLS с проверкой сертификата", () => {
    expect(sslForMode("require")).toBeTruthy();
    expect(sslForMode("require")).not.toMatchObject({ rejectUnauthorized: false });
  });

  it("PGSSLMODE=verify-full также включает TLS", () => {
    expect(sslForMode("verify-full")).toBeTruthy();
  });

  it("PGSSLMODE=no-verify включает TLS без проверки сертификата", () => {
    expect(sslForMode("no-verify")).toMatchObject({ rejectUnauthorized: false });
  });

  it("PGSSLMODE=disable отключает TLS", () => {
    expect(sslForMode("disable")).toBeFalsy();
  });

  it("без обязательных переменных пул не создаётся", async () => {
    for (const name of ["PGHOST", "PGPORT", "PGDATABASE", "PGUSER", "PGPASSWORD"]) {
      vi.stubEnv(name, "");
    }
    await closePool();
    expect(() => getPool()).toThrowError(/Missing required PostgreSQL environment variables/);
    await closePool();
  });
});
