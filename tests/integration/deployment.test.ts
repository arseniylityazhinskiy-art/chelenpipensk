import { readdirSync } from "node:fs";
import { join } from "node:path";
import { Client, type QueryResultRow } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import {
  APP_ROLE,
  MIGRATION_FILE_PATTERN,
  assertDeployConfirmation,
  deployDatabase,
  listDeploymentFiles,
  readDeploymentTarget,
} from "../../scripts/db/deploy";
import { assertSafeTestConfig } from "./harness/config";
import { dropDatabase, recreateDatabase, toDeploymentTarget } from "./harness/database";

const SCRATCH_DATABASE = "chelenpipensk_test_deploy";

async function queryScratch<T extends QueryResultRow>(
  database: string,
  sql: string,
  values: unknown[] = [],
): Promise<T[]> {
  const config = assertSafeTestConfig();
  const client = new Client({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password || undefined,
    database,
  });

  await client.connect();
  try {
    const result = await client.query<T>(sql, values);
    return result.rows;
  } finally {
    await client.end();
  }
}

describe("воспроизводимое развёртывание с нуля", () => {
  afterAll(async () => {
    await dropDatabase(assertSafeTestConfig(), SCRATCH_DATABASE);
  });

  it("не включает устаревшую supabase/schema.sql в автоматическое развёртывание", () => {
    const supabaseFiles = readdirSync(join(process.cwd(), "supabase"));

    expect(supabaseFiles).toContain("schema.sql");
    expect(MIGRATION_FILE_PATTERN.test("schema.sql")).toBe(false);
    expect(listDeploymentFiles().some((file) => file === "schema.sql")).toBe(false);
    expect(listDeploymentFiles().every((file) => MIGRATION_FILE_PATTERN.test(file))).toBe(true);
  });

  it("требует явного подтверждения и полной конфигурации подключения", () => {
    expect(() => assertDeployConfirmation({})).toThrow(/CONFIRM_DB_DEPLOY=1/);
    expect(() => assertDeployConfirmation({ CONFIRM_DB_DEPLOY: "1" })).not.toThrow();
    expect(() => readDeploymentTarget({})).toThrow(/PGHOST/);
    expect(() =>
      readDeploymentTarget({
        PGHOST: "127.0.0.1",
        PGPORT: "5432",
        PGDATABASE: "chelenpipensk",
        PGUSER: "chelenpipensk_app",
        PGPASSWORD: "secret",
      }),
    ).not.toThrow();
  });

  it("разворачивает пустую базу: роли, миграции, права и каталог", async () => {
    const config = assertSafeTestConfig();
    const target = toDeploymentTarget(config, SCRATCH_DATABASE);

    await recreateDatabase(config, SCRATCH_DATABASE);
    const deployment = await deployDatabase(target);

    expect(deployment.migrations).toEqual(listDeploymentFiles());
    expect(deployment.catalogVersion).toBe("1.5");
    expect(deployment.catalogHash).toHaveLength(64);

    const tables = await queryScratch<{ table: string }>(
      SCRATCH_DATABASE,
      `SELECT table_name AS "table" FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
        ORDER BY table_name`,
    );
    expect(tables.map((row) => row.table)).toHaveLength(10);

    const privileges = await queryScratch<{ allowed: boolean }>(
      SCRATCH_DATABASE,
      `SELECT has_table_privilege($1, 'public.players', 'SELECT') AS allowed`,
      [APP_ROLE],
    );
    expect(privileges[0]?.allowed).toBe(true);

    const noDelete = await queryScratch<{ allowed: boolean }>(
      SCRATCH_DATABASE,
      `SELECT has_table_privilege($1, 'public.pack_transactions', 'DELETE') AS allowed`,
      [APP_ROLE],
    );
    expect(noDelete[0]?.allowed).toBe(false);
  });

  it("останавливает повторное развёртывание уже инициализированной базы", async () => {
    const config = assertSafeTestConfig();
    const target = toDeploymentTarget(config, SCRATCH_DATABASE);

    await expect(deployDatabase(target)).rejects.toThrow(/уже содержит схему приложения/);
  });
});
