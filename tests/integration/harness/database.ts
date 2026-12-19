import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import {
  assertDisposableDatabaseName,
  TEST_MAINTENANCE_DATABASE,
  type TestDatabaseConfig,
} from "./config";

export const MIGRATIONS_DIRECTORY = join(process.cwd(), "supabase", "migrations");

/** Файлы миграций в том порядке, в котором их применяет тестовая база. */
export function listMigrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIRECTORY)
    .filter((file) => file.endsWith(".sql"))
    .sort();
}

/** Имя базы подставляется в SQL как идентификатор, поэтому предварительно валидируется. */
function quotedIdentifier(name: string): string {
  return `"${assertDisposableDatabaseName(name)}"`;
}

async function withClient<T>(
  config: TestDatabaseConfig,
  database: string,
  run: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password || undefined,
    database,
    connectionTimeoutMillis: 10_000,
  });

  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

/** Удаляет остатки предыдущего прогона и создаёт пустую тестовую базу. */
export async function recreateDatabase(
  config: TestDatabaseConfig,
  database: string = config.database,
): Promise<void> {
  const identifier = quotedIdentifier(database);
  await withClient(config, TEST_MAINTENANCE_DATABASE, async (client) => {
    await client.query(`DROP DATABASE IF EXISTS ${identifier} WITH (FORCE)`);
    await client.query(`CREATE DATABASE ${identifier}`);
  });
}

/** Удаляет тестовую базу; вызывается и при успешном, и при упавшем прогоне. */
export async function dropDatabase(
  config: TestDatabaseConfig,
  database: string = config.database,
): Promise<void> {
  const identifier = quotedIdentifier(database);
  await withClient(config, TEST_MAINTENANCE_DATABASE, async (client) => {
    await client.query(`DROP DATABASE IF EXISTS ${identifier} WITH (FORCE)`);
  });
}

/**
 * Готовит предпосылки миграций: миграция 202612160001 выдаёт права роли
 * chelenpipensk_app, которая во временном кластере не создаётся автоматически.
 * Сами миграции не изменяются.
 */
export async function ensureMigrationPrerequisites(
  config: TestDatabaseConfig,
  database: string = config.database,
): Promise<void> {
  await withClient(config, database, async (client) => {
    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'chelenpipensk_app') THEN
          CREATE ROLE chelenpipensk_app NOLOGIN;
        END IF;
      END
      $$;
    `);
  });
}

/** Применяет все миграции по порядку и возвращает список применённых файлов. */
export async function applyMigrations(
  config: TestDatabaseConfig,
  database: string = config.database,
): Promise<string[]> {
  const files = listMigrationFiles();
  if (files.length === 0) {
    throw new Error(`В ${MIGRATIONS_DIRECTORY} не найдено ни одного файла миграций.`);
  }

  await withClient(config, database, async (client) => {
    for (const file of files) {
      await client.query(readFileSync(join(MIGRATIONS_DIRECTORY, file), "utf8"));
    }
  });

  return files;
}
