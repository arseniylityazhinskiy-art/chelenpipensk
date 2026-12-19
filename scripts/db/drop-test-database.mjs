/**
 * Гарантированно удаляет временные тестовые базы после прогона интеграционных тестов.
 * Вызывается из CI шагом `if: always()`, поэтому срабатывает и при падении тестов,
 * и при аварийном завершении процесса Vitest (когда teardown не выполнился).
 *
 * Удаляются основная временная база (PGDATABASE) и все вспомогательные базы
 * прогона вида chelenpipensk_test_<suffix>, которые создаются отдельными
 * сценариями развёртывания.
 *
 * Скрипт работает только с именами из TEST_DATABASE_PATTERN на loopback-хосте;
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
  const existing = await client.query(
    "SELECT datname FROM pg_database WHERE datname = $1 OR datname LIKE 'chelenpipensk\\_test%'",
    [database],
  );

  const candidates = new Set([database]);
  for (const row of existing.rows) {
    if (TEST_DATABASE_PATTERN.test(row.datname)) candidates.add(row.datname);
  }

  let removed = 0;
  for (const name of candidates) {
    const present = existing.rows.some((row) => row.datname === name);
    if (!present) {
      console.log(`Временная база ${name} уже удалена.`);
      continue;
    }
    await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    console.log(`Временная база ${name} удалена шагом очистки.`);
    removed += 1;
  }

  if (removed === 0) console.log("Временных баз для удаления не найдено.");
} catch (error) {
  console.error(`Не удалось удалить временные базы: ${error.message}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
