/**
 * Развёртывание схемы «ЧленПипенск» с нуля.
 *
 * Порядок и состав шагов зафиксированы и воспроизводимы:
 *   1) scripts/db/roles.sql — роль приложения (идемпотентно);
 *   2) supabase/migrations/*.sql — по возрастанию имени файла (ровно один раз);
 *   3) scripts/db/grants.sql — минимальные права роли (идемпотентно);
 *   4) проверка зарегистрированной версии каталога и его SHA-256.
 *
 * Старая схема supabase/schema.sql не применяется: файлы отбираются только
 * из supabase/migrations по шаблону имени, всё остальное игнорируется.
 *
 * Миграции не идемпотентны, поэтому развёртывание возможно только в пустую
 * базу: повторный запуск останавливается до выполнения SQL.
 *
 * Запуск как CLI (требует явного подтверждения):
 *   CONFIRM_DB_DEPLOY=1 PGHOST=... PGDATABASE=... node scripts/db/deploy.ts
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Client } from "pg";

export const APP_ROLE = "chelenpipensk_app";
export const REPOSITORY_ROOT = process.cwd();
export const MIGRATIONS_DIRECTORY = join(REPOSITORY_ROOT, "supabase", "migrations");
export const ROLES_SCRIPT = join(REPOSITORY_ROOT, "scripts", "db", "roles.sql");
export const GRANTS_SCRIPT = join(REPOSITORY_ROOT, "scripts", "db", "grants.sql");
export const CATALOG_FILE = join(REPOSITORY_ROOT, "lib", "catalog.json");

/** Применяются только файлы миграций вида 202612150001_name.sql. */
export const MIGRATION_FILE_PATTERN = /^\d{12}_[a-z0-9_]+\.sql$/;

export type DeploymentTarget = {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
};

export type DeploymentResult = {
  database: string;
  rolesScript: string;
  migrations: string[];
  grantsScript: string;
  catalogVersion: string;
  catalogHash: string;
};

/**
 * Список файлов, которые применяет автоматическое развёртывание.
 * supabase/schema.sql (устаревшая схема) сюда не попадает никогда.
 */
export function listDeploymentFiles(): string[] {
  const files = readdirSync(MIGRATIONS_DIRECTORY)
    .filter((file) => file.endsWith(".sql"))
    .filter((file) => MIGRATION_FILE_PATTERN.test(file))
    .sort();

  if (files.length === 0) {
    throw new Error(`В ${MIGRATIONS_DIRECTORY} не найдено ни одного файла миграций.`);
  }
  if (files.includes("schema.sql")) {
    throw new Error("Устаревшая схема supabase/schema.sql попала в список развёртывания.");
  }

  return files;
}

export function catalogSha256(): string {
  return createHash("sha256").update(readFileSync(CATALOG_FILE)).digest("hex");
}

export function catalogVersion(): string {
  const catalog = JSON.parse(readFileSync(CATALOG_FILE, "utf8")) as { version?: unknown };
  if (typeof catalog.version !== "string" || !catalog.version.trim()) {
    throw new Error("В lib/catalog.json отсутствует версия каталога.");
  }
  return catalog.version;
}

export function assertDeployConfirmation(
  env: Record<string, string | undefined> = process.env,
): void {
  if (env.CONFIRM_DB_DEPLOY !== "1") {
    throw new Error(
      "Развёртывание не запущено: требуется явное подтверждение CONFIRM_DB_DEPLOY=1.",
    );
  }
}

export function readDeploymentTarget(
  env: Record<string, string | undefined> = process.env,
): DeploymentTarget {
  const problems: string[] = [];
  const required = ["PGHOST", "PGPORT", "PGDATABASE", "PGUSER", "PGPASSWORD"] as const;

  for (const name of required) {
    if (!env[name]?.trim()) problems.push(`не задана переменная ${name}`);
  }

  const port = Number((env.PGPORT ?? "").trim());
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    problems.push(`PGPORT="${env.PGPORT ?? ""}" не является корректным портом`);
  }

  if (problems.length > 0) {
    throw new Error(`Некорректная конфигурация развёртывания:\n- ${problems.join("\n- ")}`);
  }

  return {
    host: env.PGHOST!.trim(),
    port,
    database: env.PGDATABASE!.trim(),
    user: env.PGUSER!.trim(),
    password: env.PGPASSWORD!,
  };
}

function createClient(target: DeploymentTarget): Client {
  return new Client({
    host: target.host,
    port: target.port,
    database: target.database,
    user: target.user,
    password: target.password || undefined,
    connectionTimeoutMillis: 10_000,
  });
}

/** Выполняет SQL-файл целиком: каждый файл миграции сам управляет транзакцией. */
export async function applySqlFile(client: Client, path: string): Promise<void> {
  await client.query(readFileSync(path, "utf8"));
}

/** Применяет указанные файлы по порядку; используется и при развёртывании, и в тестах. */
export async function applySqlFiles(
  target: DeploymentTarget,
  files: string[],
): Promise<string[]> {
  const client = createClient(target);
  await client.connect();
  try {
    for (const file of files) await applySqlFile(client, join(MIGRATIONS_DIRECTORY, file));
    return files;
  } finally {
    await client.end();
  }
}

async function assertEmptyDatabase(client: Client, database: string): Promise<void> {
  const existing = await client.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name IN ('players', 'catalog_releases')
     ) AS exists`,
  );

  if (existing.rows[0]?.exists) {
    throw new Error(
      `База "${database}" уже содержит схему приложения. Миграции не идемпотентны: ` +
        "повторный запуск развёртывания запрещён, изменения схемы вносятся новыми файлами миграций.",
    );
  }
}

async function verifyCatalogRegistration(client: Client): Promise<{ version: string; hash: string }> {
  const expectedHash = catalogSha256();
  const expectedVersion = catalogVersion();
  const result = await client.query<{ version: string; contentHash: string | null }>(
    `SELECT version, content_hash AS "contentHash" FROM public.catalog_releases WHERE version = $1`,
    [expectedVersion],
  );

  if (result.rows.length !== 1) {
    throw new Error(
      `Ожидалась ровно одна зарегистрированная версия каталога, найдено ${result.rows.length}.`,
    );
  }

  const row = result.rows[0]!;
  if (row.version !== expectedVersion) {
    throw new Error(`Версия каталога в БД "${row.version}" не совпадает с lib/catalog.json "${expectedVersion}".`);
  }
  if (row.contentHash !== expectedHash) {
    throw new Error(
      `Хеш каталога в БД (${row.contentHash ?? "null"}) не совпадает с SHA-256 lib/catalog.json (${expectedHash}).`,
    );
  }

  return { version: row.version, hash: expectedHash };
}

/** Приводит схему с нуля: роли, миграции, права, проверка каталога. */
export async function deployDatabase(target: DeploymentTarget): Promise<DeploymentResult> {
  const migrations = listDeploymentFiles();
  const client = createClient(target);
  await client.connect();

  try {
    await assertEmptyDatabase(client, target.database);

    await applySqlFile(client, ROLES_SCRIPT);
    for (const file of migrations) {
      await applySqlFile(client, join(MIGRATIONS_DIRECTORY, file));
    }
    await applySqlFile(client, GRANTS_SCRIPT);

    const catalog = await verifyCatalogRegistration(client);

    return {
      database: target.database,
      rolesScript: "scripts/db/roles.sql",
      migrations,
      grantsScript: "scripts/db/grants.sql",
      catalogVersion: catalog.version,
      catalogHash: catalog.hash,
    };
  } finally {
    await client.end();
  }
}

async function main(): Promise<void> {
  assertDeployConfirmation();
  const target = readDeploymentTarget();
  const result = await deployDatabase(target);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

const entryPoint = process.argv[1] ? pathToFileURL(process.argv[1]).href : "";
if (import.meta.url === entryPoint) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Развёртывание остановлено: ${message}\n`);
    process.exitCode = 1;
  });
}
