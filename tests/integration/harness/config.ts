/**
 * Защита от случайного подключения интеграционных тестов к реальной базе.
 *
 * Тесты работают только с временной базой вида chelenpipensk_test[_suffix],
 * доступной по loopback-адресу (контейнер PostgreSQL в CI или локальный сервер).
 * Любая подозрительная конфигурация приводит к остановке ДО выполнения SQL.
 */

export type TestDatabaseConfig = {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
};

export const TEST_DATABASE_PREFIX = "chelenpipensk_test";
export const TEST_DATABASE_PATTERN = /^chelenpipensk_test(_[a-z0-9]{1,24})?$/;
export const TEST_MAINTENANCE_DATABASE = "postgres";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "::1", "localhost"]);

const FORBIDDEN_DATABASES = new Set([
  "postgres",
  "template0",
  "template1",
  "main",
  "production",
  "prod",
  "supabase",
  "chelenpipensk",
]);

export class UnsafeTestDatabaseError extends Error {
  constructor(problems: string[]) {
    super(
      [
        "Интеграционные тесты остановлены: конфигурация базы данных небезопасна.",
        ...problems.map((problem) => `- ${problem}`),
        "Разрешена только временная база chelenpipensk_test[_suffix] на loopback-хосте",
        "при явно заданном ALLOW_INTEGRATION_TESTS=1 (см. .github/workflows/ci.yml).",
      ].join("\n"),
    );
    this.name = "UnsafeTestDatabaseError";
  }
}

/** Проверяет, что имя базы пригодно для удаления и создания в тестах. */
export function assertDisposableDatabaseName(name: string): string {
  const database = name.trim();
  const problems: string[] = [];

  if (!TEST_DATABASE_PATTERN.test(database)) {
    problems.push(
      `имя базы "${database}" не соответствует шаблону ${String(TEST_DATABASE_PATTERN)}`,
    );
  }
  if (FORBIDDEN_DATABASES.has(database.toLowerCase())) {
    problems.push(`имя базы "${database}" зарезервировано и не может использоваться в тестах`);
  }
  if (problems.length > 0) throw new UnsafeTestDatabaseError(problems);

  return database;
}

/**
 * Возвращает проверенную конфигурацию тестовой базы или бросает
 * UnsafeTestDatabaseError до открытия любого соединения.
 */
export function assertSafeTestConfig(
  env: NodeJS.ProcessEnv = process.env,
): TestDatabaseConfig {
  const problems: string[] = [];

  if (env.ALLOW_INTEGRATION_TESTS !== "1") {
    problems.push(
      "не выставлен ALLOW_INTEGRATION_TESTS=1 (явное подтверждение запуска против временной базы)",
    );
  }

  const database = (env.PGDATABASE ?? "").trim();
  if (!TEST_DATABASE_PATTERN.test(database)) {
    problems.push(
      `PGDATABASE="${database}" не соответствует шаблону ${String(TEST_DATABASE_PATTERN)}`,
    );
  }
  if (FORBIDDEN_DATABASES.has(database.toLowerCase())) {
    problems.push(`PGDATABASE="${database}" зарезервировано и не может использоваться в тестах`);
  }

  const host = (env.PGHOST ?? "").trim().toLowerCase();
  if (!LOOPBACK_HOSTS.has(host)) {
    problems.push(
      `PGHOST="${host}" не является loopback-адресом; временная база должна быть локальной`,
    );
  }

  const port = Number((env.PGPORT ?? "").trim() || "5432");
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    problems.push(`PGPORT="${env.PGPORT ?? ""}" не является корректным номером порта`);
  }

  const user = (env.PGUSER ?? "").trim();
  if (!user) problems.push("PGUSER не задан");

  if (problems.length > 0) throw new UnsafeTestDatabaseError(problems);

  return {
    host,
    port,
    database,
    user,
    password: env.PGPASSWORD ?? "",
  };
}
