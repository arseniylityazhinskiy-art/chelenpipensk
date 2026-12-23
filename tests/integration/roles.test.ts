import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPool } from "@/lib/db";
import { assertSafeTestConfig } from "./harness/config";

/**
 * scripts/db/roles.sql без суперпользователя (как в управляемом PostgreSQL).
 *
 * Проверяется сам SQL-скрипт: имя роли приложения в нём заменяется на тестовое,
 * поэтому реальная роль кластера не затрагивается. Сценарии:
 *   - роль создаётся сразу безопасной ролью с правом CREATEROLE;
 *   - повторный запуск ничего не ломает;
 *   - уже существующую небезопасную роль не-суперпользователь исправить не
 *     может — скрипт останавливается, а суперпользователь исправляет;
 *   - без права CREATEROLE роль не создаётся.
 */

const ROLES_SQL = readFileSync(join(process.cwd(), "scripts", "db", "roles.sql"), "utf8");

const DEPLOYER_ROLE = "chelenpipensk_test_roles_deployer";
const DEPLOYER_PASSWORD = randomBytes(18).toString("hex");
const CREATED_ROLE = "chelenpipensk_roles_test";
const UNSAFE_ROLE = "chelenpipensk_roles_unsafe_test";
const LIMITED_ROLE = "chelenpipensk_test_roles_limited";
const FORBIDDEN_ROLE = "chelenpipensk_roles_forbidden_test";

/** Тот же скрипт, но с тестовым именем роли: реальный кластер не меняется. */
const rolesSqlFor = (role: string) => ROLES_SQL.replaceAll("chelenpipensk_app", role);

type RoleAttributes = {
  superuser: boolean;
  canLogin: boolean;
  createDb: boolean;
  createRole: boolean;
  replication: boolean;
  bypassRls: boolean;
};

let deployerPool: Pool;

async function roleAttributes(role: string): Promise<RoleAttributes | null> {
  const result = await getPool().query<RoleAttributes>(
    `SELECT rolsuper AS superuser,
            rolcanlogin AS "canLogin",
            rolcreatedb AS "createDb",
            rolcreaterole AS "createRole",
            rolreplication AS replication,
            rolbypassrls AS "bypassRls"
       FROM pg_roles WHERE rolname = $1`,
    [role],
  );
  return result.rows[0] ?? null;
}

beforeAll(async () => {
  const pool = getPool();
  for (const role of [FORBIDDEN_ROLE, UNSAFE_ROLE, CREATED_ROLE, LIMITED_ROLE, DEPLOYER_ROLE]) {
    await pool.query(`DROP ROLE IF EXISTS ${role}`);
  }

  await pool.query(`CREATE ROLE ${DEPLOYER_ROLE} LOGIN CREATEROLE PASSWORD '${DEPLOYER_PASSWORD}'`);
  await pool.query(`CREATE ROLE ${LIMITED_ROLE} LOGIN PASSWORD '${DEPLOYER_PASSWORD}'`);

  const config = assertSafeTestConfig();
  deployerPool = new Pool({
    host: config.host,
    port: config.port,
    database: config.database,
    user: DEPLOYER_ROLE,
    password: DEPLOYER_PASSWORD,
    max: 2,
    connectionTimeoutMillis: 5_000,
  });
});

afterAll(async () => {
  await deployerPool?.end();
  const pool = getPool();
  for (const role of [FORBIDDEN_ROLE, UNSAFE_ROLE, CREATED_ROLE, LIMITED_ROLE, DEPLOYER_ROLE]) {
    await pool.query(`DROP ROLE IF EXISTS ${role}`);
  }
});

describe("scripts/db/roles.sql в условиях без суперпользователя", () => {
  it("создаёт роль сразу с безопасными атрибутами", async () => {
    const deployer = await getPool().query<{ superuser: boolean; canCreateRole: boolean }>(
      `SELECT rolsuper AS superuser, rolcreaterole AS "canCreateRole"
         FROM pg_roles WHERE rolname = $1`,
      [DEPLOYER_ROLE],
    );
    expect(deployer.rows[0]).toEqual({ superuser: false, canCreateRole: true });

    await deployerPool.query(rolesSqlFor(CREATED_ROLE));

    expect(await roleAttributes(CREATED_ROLE)).toEqual({
      superuser: false,
      canLogin: true,
      createDb: false,
      createRole: false,
      replication: false,
      bypassRls: false,
    });
  });

  it("идемпотентен: повторный запуск не меняет безопасную роль", async () => {
    await expect(deployerPool.query(rolesSqlFor(CREATED_ROLE))).resolves.toBeDefined();
    expect(await roleAttributes(CREATED_ROLE)).toMatchObject({ canLogin: true, superuser: false });
  });

  it("останавливается, если существующую небезопасную роль нельзя исправить", async () => {
    await getPool().query(`CREATE ROLE ${UNSAFE_ROLE} SUPERUSER`);

    const error = await deployerPool.query(rolesSqlFor(UNSAFE_ROLE)).then(
      () => {
        throw new Error("Ожидался отказ: не-суперпользователь не может снять SUPERUSER.");
      },
      (reason: unknown) => reason as { message?: string; code?: string },
    );

    expect(error.message).toMatch(/небезопасна/);
    expect(error.message).toMatch(/суперпользовател/);
    expect(await roleAttributes(UNSAFE_ROLE)).toMatchObject({ superuser: true });

    // Суперпользователь исправляет роль тем же скриптом.
    await getPool().query(rolesSqlFor(UNSAFE_ROLE));
    expect(await roleAttributes(UNSAFE_ROLE)).toEqual({
      superuser: false,
      canLogin: true,
      createDb: false,
      createRole: false,
      replication: false,
      bypassRls: false,
    });
  });

  it("не создаёт роль без права CREATEROLE", async () => {
    const config = assertSafeTestConfig();
    const limitedPool = new Pool({
      host: config.host,
      port: config.port,
      database: config.database,
      user: LIMITED_ROLE,
      password: DEPLOYER_PASSWORD,
      max: 1,
      connectionTimeoutMillis: 5_000,
    });

    try {
      await expect(limitedPool.query(rolesSqlFor(FORBIDDEN_ROLE))).rejects.toMatchObject({ code: "42501" });
      expect(await roleAttributes(FORBIDDEN_ROLE)).toBeNull();
    } finally {
      await limitedPool.end();
    }
  });
});
