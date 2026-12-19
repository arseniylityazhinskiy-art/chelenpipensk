/**
 * Гарантированно удаляет временную тестовую базу после прогона интеграционных тестов.
 * Вызывается из CI шагом `if: always()`, поэтому срабатывает и при падении тестов,
 * и при аварийном завершении процесса Vitest (когда teardown не выполнился).
 *
 * Скрипт работает только с именем из TEST_DATABASE_PATTERN на loopback-хосте;
 * при любой другой конфигурации он завершается с кодом 1 до выполнения SQL.
 */
import pg from "pg";

const TEST_DATABASE_PATTERN = /^chelenpipensk_test(_[a-z0-9]{1,24})?$/;
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "::1", "localhost"]);

const database = (process.env.PGDATABASE ?? "").trim();
const host = (process.env.PGHOST ?? "").trim().toLowerCase();

if (!TEST_DATABASE_PATTERN.test(database)) {
  console.error(`Отказ: "${database}" не является временной тестовой базой.`);
  process.exit(1);
}

if (!LOOPBACK_HOSTS.has(host)) {
  console.error(`Отказ: хост "${host}" не является loopback-адресом.`);
  process.exit(1);
}

const client = new pg.Client({
  host,
  port: Number(process.env.PGPORT ?? 5432),
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD || undefined,
  database: "postgres",
  connectionTimeoutMillis: 10_000,
});

try {
  await client.connect();
  const existing = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [database]);

  if (existing.rowCount === 0) {
    console.log(`Временная база ${database} уже удалена.`);
  } else {
    await client.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
    console.log(`Временная база ${database} удалена шагом очистки.`);
  }
} catch (error) {
  console.error(`Не удалось удалить временную базу ${database}: ${error.message}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
