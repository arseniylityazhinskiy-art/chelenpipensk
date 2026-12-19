import { Client, type QueryResultRow } from "pg";
import type { DeploymentTarget } from "../../../scripts/db/deploy";
import {
  assertDisposableDatabaseName,
  TEST_MAINTENANCE_DATABASE,
  type TestDatabaseConfig,
} from "./config";

/** Имя базы подставляется в SQL как идентификатор, поэтому предварительно валидируется. */
function quotedIdentifier(name: string): string {
  return `"${assertDisposableDatabaseName(name)}"`;
}

/** Конфигурация подключения к PostgreSQL для тестового развёртывания. */
export function toDeploymentTarget(
  config: TestDatabaseConfig,
  database: string = config.database,
): DeploymentTarget {
  return {
    host: config.host,
    port: config.port,
    database: assertDisposableDatabaseName(database),
    user: config.user,
    password: config.password,
  };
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

/** Выполняет запрос к вспомогательной базе прогона (проверки и подготовка состояния). */
export async function queryRows<T extends QueryResultRow>(
  config: TestDatabaseConfig,
  database: string,
  sql: string,
  values: unknown[] = [],
): Promise<T[]> {
  return withClient(config, assertDisposableDatabaseName(database), async (client) => {
    const result = await client.query<T>(sql, values);
    return result.rows;
  });
}

/**
 * Создаёт абсолютно пустую тестовую базу: TEMPLATE template0 гарантирует,
 * что в неё не попадут объекты из template1.
 */
export async function recreateDatabase(
  config: TestDatabaseConfig,
  database: string = config.database,
): Promise<void> {
  const identifier = quotedIdentifier(database);
  await withClient(config, TEST_MAINTENANCE_DATABASE, async (client) => {
    await client.query(`DROP DATABASE IF EXISTS ${identifier} WITH (FORCE)`);
    await client.query(`CREATE DATABASE ${identifier} TEMPLATE template0`);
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
