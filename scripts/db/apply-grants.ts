/**
 * Применение модели ролей и прав к УЖЕ СУЩЕСТВУЮЩЕЙ базе.
 *
 * Команда выполняет только два скрипта:
 *   1) scripts/db/roles.sql — роль приложения (идемпотентно);
 *   2) scripts/db/grants.sql — минимальные права этой роли (идемпотентно).
 *
 * Она намеренно НЕ умеет: применять миграции, создавать или изменять таблицы,
 * удалять данные и запускать полное развёртывание deployDatabase. Если схема
 * ещё не развёрнута, команда останавливается до выполнения SQL.
 *
 * Суперпользователь не обязателен: в управляемом PostgreSQL (Neon) его нет.
 * Достаточно роли-владельца схемы с правом CREATEROLE, если роль приложения
 * ещё не создана (см. scripts/db/roles.sql). Атрибуты, которые вправе менять
 * только суперпользователь, не-суперпользователем не выставляются: если роль
 * уже небезопасна, команда останавливается с понятным сообщением.
 *
 * Пароль роли приложения задаётся оператором отдельно и никогда не выводится
 * этой командой.
 *
 * Запуск как CLI (требует явного подтверждения):
 *   CONFIRM_DB_GRANTS=1 PGHOST=... PGDATABASE=... npm run db:apply-grants
 */
import { Client } from "pg";
import { pathToFileURL } from "node:url";
// Явное расширение .ts: файл запускается напрямую через node (type stripping),
// который не достраивает расширения относительных импортов.
import {
  APP_ROLE,
  GRANTS_SCRIPT,
  ROLES_SCRIPT,
  applySqlFile,
  readDeploymentTarget,
  type DeploymentTarget,
} from "./deploy.ts";

export const GRANTS_CONFIRMATION_VARIABLE = "CONFIRM_DB_GRANTS";

/** Служебные базы кластера: роли и права к ним не применяются. */
export const SYSTEM_DATABASES = new Set(["postgres", "template0", "template1"]);

/** Таблицы, на которые скрипт выдаёт права роли приложения. */
export const CRAFT_GRANT = "GRANT SELECT, INSERT ON TABLE public.card_crafts TO chelenpipensk_app;";
export const GRANTED_TABLES = [
  "auth_rate_limits",
  "battle_actions",
  "battle_rewards",
  "battle_sessions",
  "card_crafts",
  "catalog_releases",
  "pack_openings",
  "pack_transactions",
  "player_collection",
  "player_deck_cards",
  "player_decks",
  "player_sessions",
  "player_wallets",
  "players",
];

export type GrantsResult = {
  database: string;
  user: string;
  role: string;
  tables: string[];
  privilegesChecked: number;
};

/** Явное подтверждение: команда меняет права существующей базы. */
export function assertGrantsConfirmation(
  env: Record<string, string | undefined> = process.env,
): void {
  if (env[GRANTS_CONFIRMATION_VARIABLE] !== "1") {
    throw new Error(
      `Применение ролей и прав не запущено: требуется явное подтверждение ` +
        `${GRANTS_CONFIRMATION_VARIABLE}=1 (команда меняет права существующей базы).`,
    );
  }
}

/**
 * Проверяет параметры подключения и имя целевой базы.
 * Служебные базы PostgreSQL отклоняются: там нет схемы приложения.
 */
export function readGrantsTarget(
  env: Record<string, string | undefined> = process.env,
): DeploymentTarget {
  const target = readDeploymentTarget(env);

  if (SYSTEM_DATABASES.has(target.database.toLowerCase())) {
    throw new Error(
      `PGDATABASE="${target.database}" — служебная база PostgreSQL. ` +
        "Роли и права применяются к базе приложения, а не к служебной базе кластера.",
    );
  }

  if (/\s/.test(target.database)) {
    throw new Error(`PGDATABASE="${target.database}" содержит пробельные символы — это не имя базы.`);
  }

  return target;
}

function describe(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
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

async function applyScript(client: Client, path: string, label: string): Promise<void> {
  try {
    await applySqlFile(client, path);
  } catch (error) {
    throw new Error(
      `Не удалось применить ${label}: ${describe(error)}. ` +
        "Изменения не завершены; повторный запуск безопасен (скрипты идемпотентны).",
    );
  }
}

/**
 * Проверяет, что схема приложения уже развёрнута: права выдаются только
 * существующим таблицам.
 *
 * Читается системный каталог, а не information_schema: представления
 * information_schema скрывают объекты, на которые у текущей роли нет прав,
 * поэтому проверка под ролью без прав на таблицы ложно сообщала бы, что схемы
 * нет (в управляемом PostgreSQL такие роли встречаются).
 */
async function assertSchemaReady(client: Client, database: string): Promise<string[]> {
  const result = await client.query<{ table: string }>(
    `SELECT c.relname AS "table"
       FROM pg_catalog.pg_class c
       JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relkind IN ('r', 'p')
        AND c.relname = ANY($1::text[])`,
    [GRANTED_TABLES],
  );
  const present = result.rows.map((row) => row.table).sort();
  const missing = GRANTED_TABLES.filter((table) => !present.includes(table));

  if (missing.length > 0) {
    throw new Error(
      `База "${database}" не содержит схемы приложения: отсутствуют таблицы ${missing.join(", ")}. ` +
        "Сначала разверните схему командой npm run db:deploy; роли и права не применены.",
    );
  }

  return present;
}

/** Атрибуты роли приложения, которые важны для безопасности. */
export type AppRoleAttributes = {
  exists: boolean;
  superuser: boolean;
  canLogin: boolean;
  createDb: boolean;
  createRole: boolean;
  replication: boolean;
  bypassRls: boolean;
};

export type RoleProvisioningInput = {
  /** Возможности роли, выполняющей развёртывание. */
  deployer: { superuser: boolean; canCreateRole: boolean };
  appRole: AppRoleAttributes;
};

/**
 * Проверяет, что развёртывание сможет создать безопасную роль приложения.
 *
 * Суперпользователь не требуется: роль создаётся сразу с безопасными
 * атрибутами. Ограничение только одно — если роль уже существует с
 * атрибутами SUPERUSER/REPLICATION/BYPASSRLS, снять их вправе только
 * суперпользователь, и развёртывание должно остановиться, а не продолжать
 * работу с небезопасной ролью.
 */
export function roleProvisioningProblems(input: RoleProvisioningInput): string[] {
  const { deployer, appRole } = input;

  if (!appRole.exists) {
    if (deployer.superuser || deployer.canCreateRole) return [];
    return [
      `роль ${APP_ROLE} отсутствует, а текущая роль не имеет права создавать роли (нужен CREATEROLE)`,
    ];
  }

  const unsafe = [
    appRole.superuser ? "SUPERUSER" : null,
    appRole.replication ? "REPLICATION" : null,
    appRole.bypassRls ? "BYPASSRLS" : null,
  ].filter((attribute): attribute is string => attribute !== null);

  if (unsafe.length > 0 && !deployer.superuser) {
    return [
      `роль ${APP_ROLE} уже существует с атрибутами ${unsafe.join(", ")}, ` +
        "а снять их вправе только суперпользователь",
    ];
  }

  return [];
}

/** Читает состояние роли приложения и проверяет возможность развернуть её безопасно. */
async function assertRoleProvisioning(client: Client, user: string): Promise<void> {
  const deployerResult = await client.query<{ superuser: boolean; canCreateRole: boolean }>(
    `SELECT rolsuper AS superuser, rolcreaterole AS "canCreateRole"
       FROM pg_roles WHERE rolname = current_user`,
  );
  const appRoleResult = await client.query<{
    superuser: boolean;
    canLogin: boolean;
    createDb: boolean;
    createRole: boolean;
    replication: boolean;
    bypassRls: boolean;
  }>(
    `SELECT rolsuper AS superuser,
            rolcanlogin AS "canLogin",
            rolcreatedb AS "createDb",
            rolcreaterole AS "createRole",
            rolreplication AS replication,
            rolbypassrls AS "bypassRls"
       FROM pg_roles WHERE rolname = $1`,
    [APP_ROLE],
  );

  const appRoleRow = appRoleResult.rows[0];
  const problems = roleProvisioningProblems({
    deployer: {
      superuser: deployerResult.rows[0]?.superuser === true,
      canCreateRole: deployerResult.rows[0]?.canCreateRole === true,
    },
    appRole: appRoleRow
      ? {
          exists: true,
          superuser: appRoleRow.superuser,
          canLogin: appRoleRow.canLogin,
          createDb: appRoleRow.createDb,
          createRole: appRoleRow.createRole,
          replication: appRoleRow.replication,
          bypassRls: appRoleRow.bypassRls,
        }
      : {
          exists: false,
          superuser: false,
          canLogin: false,
          createDb: false,
          createRole: false,
          replication: false,
          bypassRls: false,
        },
  });

  if (problems.length > 0) {
    throw new Error(
      `Подключение выполнено ролью "${user}", но развернуть роль приложения нельзя:\n- ${problems.join("\n- ")}`,
    );
  }
}

/** Минимальный набор проверок: нужные права выданы, лишние — нет. */
const PRIVILEGE_EXPECTATIONS: { table: string; privilege: string; allowed: boolean }[] = [
  { table: "players", privilege: "SELECT", allowed: true },
  { table: "players", privilege: "INSERT", allowed: true },
  { table: "players", privilege: "UPDATE", allowed: true },
  { table: "players", privilege: "DELETE", allowed: false },
  { table: "player_deck_cards", privilege: "DELETE", allowed: true },
  { table: "pack_transactions", privilege: "SELECT", allowed: true },
  { table: "pack_transactions", privilege: "DELETE", allowed: false },
  { table: "pack_openings", privilege: "INSERT", allowed: true },
  { table: "card_crafts", privilege: "SELECT", allowed: true },
  { table: "card_crafts", privilege: "INSERT", allowed: true },
  { table: "card_crafts", privilege: "UPDATE", allowed: false },
  { table: "card_crafts", privilege: "DELETE", allowed: false },
  { table: "catalog_releases", privilege: "SELECT", allowed: true },
  { table: "catalog_releases", privilege: "UPDATE", allowed: false },
  { table: "auth_rate_limits", privilege: "DELETE", allowed: true },
  // Бои: сервер ведёт партию, но не удаляет её; журнал и награды — только добавление.
  { table: "battle_sessions", privilege: "SELECT", allowed: true },
  { table: "battle_sessions", privilege: "UPDATE", allowed: true },
  { table: "battle_sessions", privilege: "DELETE", allowed: false },
  { table: "battle_actions", privilege: "INSERT", allowed: true },
  { table: "battle_actions", privilege: "UPDATE", allowed: false },
  { table: "battle_rewards", privilege: "INSERT", allowed: true },
  { table: "battle_rewards", privilege: "DELETE", allowed: false },
];

async function verifyPrivileges(client: Client, database: string): Promise<number> {
  const problems: string[] = [];

  for (const expectation of PRIVILEGE_EXPECTATIONS) {
    const result = await client.query<{ allowed: boolean }>(
      `SELECT has_table_privilege($1, $2, $3) AS allowed`,
      [APP_ROLE, `public.${expectation.table}`, expectation.privilege],
    );
    const allowed = result.rows[0]?.allowed === true;

    if (allowed !== expectation.allowed) {
      problems.push(
        `${APP_ROLE} ${expectation.privilege} на public.${expectation.table}: ` +
          `ожидалось ${expectation.allowed ? "разрешено" : "запрещено"}, получено ${allowed ? "разрешено" : "запрещено"}`,
      );
    }
  }

  const schema = await client.query<{ usage: boolean; create: boolean }>(
    `SELECT has_schema_privilege($1, 'public', 'USAGE') AS usage,
            has_schema_privilege($1, 'public', 'CREATE') AS create`,
    [APP_ROLE],
  );
  if (schema.rows[0]?.usage !== true) {
    problems.push(`${APP_ROLE} не имеет USAGE на схему public`);
  }
  if (schema.rows[0]?.create === true) {
    problems.push(`${APP_ROLE} имеет CREATE на схему public — это лишнее право`);
  }

  if (problems.length > 0) {
    throw new Error(
      `Права роли приложения в базе "${database}" не совпадают с ожидаемыми:\n- ${problems.join("\n- ")}`,
    );
  }

  return PRIVILEGE_EXPECTATIONS.length + 2;
}

/**
 * Применяет только роли и права. Ни миграции, ни DDL, ни удаление данных
 * здесь не выполняются — это гарантия самой команды, а не соглашение.
 */
export async function applyRolesAndGrants(target: DeploymentTarget): Promise<GrantsResult> {
  const client = createClient(target);

  try {
    await client.connect();
  } catch (error) {
    throw new Error(
      `Не удалось подключиться к базе "${target.database}" на ${target.host}:${target.port} ` +
        `под ролью "${target.user}": ${describe(error)}`,
    );
  }

  try {
    const identity = await client.query<{ database: string }>(`SELECT current_database() AS database`);
    const connectedTo = identity.rows[0]?.database ?? "";

    if (connectedTo !== target.database) {
      throw new Error(
        `Подключение установлено к базе "${connectedTo}" вместо "${target.database}". Роли и права не применены.`,
      );
    }

    await assertRoleProvisioning(client, target.user);
    const tables = await assertSchemaReady(client, target.database);

    await applyScript(client, ROLES_SCRIPT, "scripts/db/roles.sql");
    await applyScript(client, GRANTS_SCRIPT, "scripts/db/grants.sql");
    await client.query(CRAFT_GRANT);

    const privilegesChecked = await verifyPrivileges(client, target.database);

    return {
      database: target.database,
      user: target.user,
      role: APP_ROLE,
      tables,
      privilegesChecked,
    };
  } finally {
    await client.end().catch(() => {});
  }
}

async function main(): Promise<void> {
  assertGrantsConfirmation();
  const target = readGrantsTarget();
  const result = await applyRolesAndGrants(target);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

const entryPoint = process.argv[1] ? pathToFileURL(process.argv[1]).href : "";
if (import.meta.url === entryPoint) {
  main().catch((error: unknown) => {
    process.stderr.write(`Применение ролей и прав остановлено: ${describe(error)}\n`);
    process.exitCode = 1;
  });
}
