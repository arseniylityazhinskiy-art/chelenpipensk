import { randomBytes } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { applyRolesAndGrants } from "../../scripts/db/apply-grants";
import { APP_ROLE, deployDatabase, type DeploymentTarget } from "../../scripts/db/deploy";
import { assertSafeTestConfig, type TestDatabaseConfig } from "./harness/config";
import {
  dropDatabase,
  queryRows,
  recreateDatabase,
  toDeploymentTarget,
} from "./harness/database";

const SCRATCH_DATABASE = "chelenpipensk_test_grants";
const LIMITED_ROLE = "chelenpipensk_test_grants_reader";
const LIMITED_PASSWORD = randomBytes(18).toString("hex");

function scratchTarget(database = SCRATCH_DATABASE): DeploymentTarget {
  return toDeploymentTarget(assertSafeTestConfig(), database);
}

/** Слепок структуры public: отношения, ограничения и колонки. */
async function schemaSnapshot(config: TestDatabaseConfig, database = SCRATCH_DATABASE): Promise<string> {
  const rows = await queryRows<{ snapshot: string | null }>(
    config,
    database,
    `SELECT string_agg(line, E'\\n' ORDER BY line) AS snapshot
       FROM (
         SELECT 'relation ' || relkind::text || ' ' || relname AS line
           FROM pg_class WHERE relnamespace = 'public'::regnamespace
         UNION ALL
         SELECT 'constraint ' || conname || ' ' || contype::text
           FROM pg_constraint WHERE connamespace = 'public'::regnamespace
         UNION ALL
         SELECT 'column ' || table_name || '.' || column_name || ' ' || data_type
           FROM information_schema.columns WHERE table_schema = 'public'
       ) AS parts`,
  );

  return rows[0]?.snapshot ?? "";
}

async function tablePrivilege(
  config: TestDatabaseConfig,
  table: string,
  privilege: string,
  database = SCRATCH_DATABASE,
): Promise<boolean> {
  const rows = await queryRows<{ allowed: boolean }>(
    config,
    database,
    `SELECT has_table_privilege($1, $2, $3) AS allowed`,
    [APP_ROLE, `public.${table}`, privilege],
  );
  return rows[0]?.allowed === true;
}

async function catalogState(config: TestDatabaseConfig): Promise<string> {
  const rows = await queryRows<{ version: string; hash: string | null; count: string }>(
    config,
    SCRATCH_DATABASE,
    `SELECT version, content_hash AS hash, (SELECT count(*)::text FROM public.catalog_releases) AS count
       FROM public.catalog_releases`,
  );
  return JSON.stringify(rows);
}

describe("применение ролей и прав к существующей базе", () => {
  afterAll(async () => {
    const config = assertSafeTestConfig();
    await queryRows(config, "chelenpipensk_test", `DROP ROLE IF EXISTS ${LIMITED_ROLE}`).catch(() => {});
    await dropDatabase(config, SCRATCH_DATABASE);
  });

  it("отказывается работать на неразвёрнутой базе и ничего не создаёт", async () => {
    const config = assertSafeTestConfig();
    await recreateDatabase(config, SCRATCH_DATABASE);

    await expect(applyRolesAndGrants(scratchTarget())).rejects.toThrow(/не содержит схемы приложения/);

    const tables = await queryRows<{ table: string }>(
      config,
      SCRATCH_DATABASE,
      `SELECT table_name AS "table" FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
    );
    expect(tables).toHaveLength(0);
  });

  it("применяет роли и права, не меняя схему и данные", async () => {
    const config = assertSafeTestConfig();
    await recreateDatabase(config, SCRATCH_DATABASE);
    await deployDatabase(scratchTarget());

    const schemaBefore = await schemaSnapshot(config);
    const catalogBefore = await catalogState(config);

    // Имитируем базу, где права роли приложения ещё не выданы.
    await queryRows(
      config,
      SCRATCH_DATABASE,
      `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${APP_ROLE};
       REVOKE USAGE ON SCHEMA public FROM ${APP_ROLE};`,
    );
    expect(await tablePrivilege(config, "players", "SELECT")).toBe(false);

    const result = await applyRolesAndGrants(scratchTarget());

    expect(result).toMatchObject({
      database: SCRATCH_DATABASE,
      role: APP_ROLE,
      privilegesChecked: 24,
    });
    expect(result.tables).toEqual([...result.tables].sort());
    expect(result.tables).toHaveLength(14);

    expect(await tablePrivilege(config, "players", "SELECT")).toBe(true);
    expect(await tablePrivilege(config, "players", "DELETE")).toBe(false);
    expect(await tablePrivilege(config, "pack_transactions", "INSERT")).toBe(true);
    expect(await tablePrivilege(config, "card_crafts", "INSERT")).toBe(true);
    expect(await tablePrivilege(config, "card_crafts", "UPDATE")).toBe(false);
    expect(await tablePrivilege(config, "catalog_releases", "UPDATE")).toBe(false);

    // Бои: сервер ведёт партию, журнал решений и награды — только добавление.
    expect(await tablePrivilege(config, "battle_sessions", "SELECT")).toBe(true);
    expect(await tablePrivilege(config, "battle_sessions", "UPDATE")).toBe(true);
    expect(await tablePrivilege(config, "battle_sessions", "DELETE")).toBe(false);
    expect(await tablePrivilege(config, "battle_actions", "INSERT")).toBe(true);
    expect(await tablePrivilege(config, "battle_actions", "UPDATE")).toBe(false);
    expect(await tablePrivilege(config, "battle_rewards", "INSERT")).toBe(true);
    expect(await tablePrivilege(config, "battle_rewards", "DELETE")).toBe(false);

    const role = await queryRows<{ superuser: boolean; canLogin: boolean }>(
      config,
      SCRATCH_DATABASE,
      `SELECT rolsuper AS superuser, rolcanlogin AS "canLogin" FROM pg_roles WHERE rolname = $1`,
      [APP_ROLE],
    );
    expect(role[0]).toEqual({ superuser: false, canLogin: true });

    expect(await schemaSnapshot(config)).toBe(schemaBefore);
    expect(await catalogState(config)).toBe(catalogBefore);
  });

  it("не запускает миграции: повторный вызов не меняет схему", async () => {
    const config = assertSafeTestConfig();
    const schemaBefore = await schemaSnapshot(config);

    await applyRolesAndGrants(scratchTarget());
    await applyRolesAndGrants(scratchTarget());

    expect(await schemaSnapshot(config)).toBe(schemaBefore);
  });

  it("объясняет отказ, если у роли нет прав выдать гранты", async () => {
    const config = assertSafeTestConfig();

    // Тест самодостаточен: база разворачивается заново, роль-читатель не владеет схемой.
    await recreateDatabase(config, SCRATCH_DATABASE);
    await deployDatabase(scratchTarget());

    await queryRows(
      config,
      "chelenpipensk_test",
      `DO $$
       BEGIN
         IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${LIMITED_ROLE}') THEN
           CREATE ROLE ${LIMITED_ROLE} LOGIN PASSWORD '${LIMITED_PASSWORD}';
         END IF;
       END
       $$;`,
    );

    const target: DeploymentTarget = {
      ...scratchTarget(),
      user: LIMITED_ROLE,
      password: LIMITED_PASSWORD,
    };

    const message = await applyRolesAndGrants(target).then(
      () => {
        throw new Error("Ожидался отказ для роли без прав выдать гранты.");
      },
      (error: unknown) => (error instanceof Error ? error.message : String(error)),
    );

    // Не-владелец схемы не может выдать права: сообщение полезно и без пароля.
    expect(message).toMatch(/Не удалось применить scripts\/db\/grants\.sql/);
    expect(message).toMatch(/permission denied/);
    expect(message).not.toContain(LIMITED_PASSWORD);
  });

  it("сообщает понятную ошибку при недоступной базе, не раскрывая пароль", async () => {
    // Пароль задаётся отдельно от окружения: в CI он совпадает с именем роли,
    // и проверка на утечку была бы бессмысленной.
    const unreachablePassword = randomBytes(18).toString("hex");
    const target: DeploymentTarget = {
      ...scratchTarget("chelenpipensk_test_absent"),
      password: unreachablePassword,
    };

    const message = await applyRolesAndGrants(target).then(
      () => {
        throw new Error("Ожидался отказ при подключении к несуществующей базе.");
      },
      (error: unknown) => (error instanceof Error ? error.message : String(error)),
    );

    expect(message).toMatch(/Не удалось подключиться/);
    expect(message).toContain("chelenpipensk_test_absent");
    expect(message).toContain(target.user);
    expect(message).not.toContain(unreachablePassword);
  });
});
