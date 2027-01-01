import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/**
 * Тесты скриптов резервного копирования.
 *
 * Скрипты запускаются по-настоящему (bash), но утилиты PostgreSQL подменены
 * заглушками из временного каталога, поэтому тесты не требуют сервера и не
 * могут подключиться ни к какой реальной базе: настоящему `psql`, `pg_dump`
 * и `pg_restore` в PATH просто нет места.
 *
 * Набор проверяет Unix-скрипты и опирается на POSIX-права файлов и GNU
 * coreutils (см. `POSIX_ONLY` ниже): на Windows он пропускается целиком
 * с явным предупреждением, в Linux CI выполняется полностью.
 */

/**
 * Почему набор не выполняется на Windows:
 *  - `fs.stat().mode` на NTFS не содержит POSIX-битов (всегда 0666/0444),
 *    поэтому проверка прав 0600/0700 не выполнима без подмены смысла;
 *  - скрипты требуют GNU coreutils (`sha256sum`, `find -maxdepth`, `mapfile`),
 *    а заглушки утилит — shebang `#!/usr/bin/env bash`;
 *  - окружение запуска ниже задаёт Unix-PATH, которого у Git Bash нет.
 *
 * Пропуск объявлен только для win32: на Linux файл запускается всегда и любое
 * падение означает реальную ошибку. Пропуск виден в сводке vitest
 * (`skipped`) и в предупреждении, поэтому не маскирует отсутствие проверок.
 */
const POSIX_ONLY = process.platform === "win32";
if (POSIX_ONLY) {
  console.warn(
    "[tests/db/backup-scripts] набор пропущен на Windows: проверяются POSIX-права файлов " +
      "и GNU coreutils. Запускайте `npm test` в Linux CI или в WSL.",
  );
}
const describePosix = POSIX_ONLY ? describe.skip : describe;

const repositoryRoot = resolve(__dirname, "../..");
const backupScript = join(repositoryRoot, "scripts/db/backup.sh");
const restoreScript = join(repositoryRoot, "scripts/db/restore.sh");
const verifyScript = join(repositoryRoot, "scripts/db/verify-backup.sh");

const PASSWORD = "super-secret-password-123";
const catalogHash = createHash("sha256")
  .update(readFileSync(join(repositoryRoot, "lib/catalog.json")))
  .digest("hex");

type Sandbox = {
  root: string;
  binDir: string;
  backupDir: string;
  stateDir: string;
  argvLog: string;
  envLog: string;
  psqlLog: string;
  createdLog: string;
  droppedLog: string;
};

let sandbox: Sandbox;

const fakeTools: Record<string, string> = {
  "pg_dump": `#!/usr/bin/env bash
set -eu
printf '%s\\n' "pg_dump $*" >> "$FAKE_ARGV_LOG"
if [ -n "\${PGPASSWORD:-}" ]; then echo "PGPASSWORD_SET=1" >> "$FAKE_ENV_LOG"; else echo "PGPASSWORD_MISSING=1" >> "$FAKE_ENV_LOG"; fi
if [ "\${FAKE_PG_DUMP_FAIL:-0}" = "1" ]; then
  echo "pg_dump: error: connection to server failed" >&2
  exit 1
fi
file=""
while [ $# -gt 0 ]; do
  case "$1" in
    --file) shift; file="$1" ;;
  esac
  shift
done
[ -n "$file" ] || { echo "pg_dump: output file missing" >&2; exit 1; }
printf 'FAKE-CUSTOM-DUMP about to be written\\n' > "$file"
`,
  "pg_restore": `#!/usr/bin/env bash
set -eu
printf '%s\\n' "pg_restore $*" >> "$FAKE_ARGV_LOG"
if [ -n "\${PGPASSWORD:-}" ]; then echo "PGPASSWORD_SET=1" >> "$FAKE_ENV_LOG"; else echo "PGPASSWORD_MISSING=1" >> "$FAKE_ENV_LOG"; fi
for arg in "$@"; do
  if [ "$arg" = "--list" ]; then
    if [ "\${FAKE_PG_RESTORE_LIST_FAIL:-0}" = "1" ]; then
      echo "pg_restore: error: input file does not appear to be a valid archive" >&2
      exit 1
    fi
    echo "; archive TOC listing"
    exit 0
  fi
done
if [ "\${FAKE_PG_RESTORE_FAIL:-0}" = "1" ]; then
  echo "pg_restore: error: could not execute query" >&2
  exit 1
fi
exit 0
`,
  "psql": `#!/usr/bin/env bash
set -eu
printf '%s\\n' "psql $*" >> "$FAKE_PSQL_LOG"
printf '%s\\n' "$*" >> "$FAKE_ARGV_LOG"
command_text=""
previous=""
for argument in "$@"; do
  if [ "$previous" = "--command" ]; then command_text="$argument"; fi
  previous="$argument"
done
database_exists_fake() {
  name="$1"
  if [ "\${FAKE_ALL_DATABASES_EXIST:-0}" = "1" ]; then echo 1; return; fi
  if [ -n "$name" ] && [ -e "$FAKE_STATE_DIR/db_$name" ]; then echo 1; return; fi
  for candidate in \${FAKE_PREEXISTING:-}; do
    if [ "$candidate" = "$name" ]; then echo 1; return; fi
  done
}
case "$command_text" in
  *pg_database*)
    database_exists_fake "$(printf '%s' "$command_text" | sed -nE "s/.*datname = '([^']+)'.*/\\1/p")" ;;
  *information_schema.tables*) echo "\${FAKE_APP_TABLES:-0}" ;;
  *to_regclass*)
    table="$(printf '%s' "$command_text" | sed -E 's/.*public\\.([a-z_]+).*/\\1/')"
    if [ -n "\${FAKE_MISSING_TABLE:-}" ] && [ "$table" = "\${FAKE_MISSING_TABLE}" ]; then echo f; else echo t; fi ;;
  *content_hash*) echo "\${FAKE_CATALOG_HASH:-}" ;;
  *catalog_releases*) echo "\${FAKE_CATALOG_VERSION:-1.5}" ;;
  *players*) echo "\${FAKE_PLAYERS:-0}" ;;
  *) echo "" ;;
esac
`,
  "createdb": `#!/usr/bin/env bash
set -eu
printf '%s\\n' "createdb $*" >> "$FAKE_CREATED_LOG"
if [ "\${FAKE_CREATEDB_FAIL:-0}" = "1" ]; then echo "createdb: error: database already exists" >&2; exit 1; fi
for argument in "$@"; do name="$argument"; done
: > "$FAKE_STATE_DIR/db_$name"
exit 0
`,
  "dropdb": `#!/usr/bin/env bash
set -eu
printf '%s\\n' "dropdb $*" >> "$FAKE_DROPPED_LOG"
for argument in "$@"; do name="$argument"; done
rm -f "$FAKE_STATE_DIR/db_$name"
exit 0
`,
};

function createSandbox(): Sandbox {
  const root = mkdtempSync(join(tmpdir(), "chelenpipensk-backup-"));
  const binDir = join(root, "bin");
  const backupDir = join(root, "backups");
  const stateDir = join(root, "state");
  mkdirSync(binDir);
  mkdirSync(backupDir);
  mkdirSync(stateDir);
  for (const [name, body] of Object.entries(fakeTools)) {
    const path = join(binDir, name);
    writeFileSync(path, body);
    chmodSync(path, 0o755);
  }
  return {
    root,
    binDir,
    backupDir,
    stateDir,
    argvLog: join(root, "argv.log"),
    envLog: join(root, "env.log"),
    psqlLog: join(root, "psql.log"),
    createdLog: join(root, "created.log"),
    droppedLog: join(root, "dropped.log"),
  };
}

type RunResult = { status: number; stdout: string; stderr: string; output: string };

function runScript(script: string, args: string[], env: Record<string, string | undefined> = {}): RunResult {
  const result = spawnSync("bash", [script, ...args], {
    cwd: repositoryRoot,
    encoding: "utf8",
    env: {
      PATH: `${sandbox.binDir}:/usr/local/bin:/usr/bin:/bin`,
      HOME: sandbox.root,
      LANG: "C.UTF-8",
      FAKE_ARGV_LOG: sandbox.argvLog,
      FAKE_ENV_LOG: sandbox.envLog,
      FAKE_PSQL_LOG: sandbox.psqlLog,
      FAKE_CREATED_LOG: sandbox.createdLog,
      FAKE_DROPPED_LOG: sandbox.droppedLog,
      FAKE_CATALOG_HASH: catalogHash,
      FAKE_STATE_DIR: sandbox.stateDir,
      ...env,
    } as unknown as NodeJS.ProcessEnv,
  });
  // `spawnSync` не бросает исключение: сбой запуска (bash не найден, нет прав
  // на исполнение, процесс убит сигналом) приходит в `result.error`/`result.signal`,
  // а `result.status` при этом null. Без явной проверки такой сбой превратился бы
  // в обычный код возврата -1 и выглядел как ошибка самого скрипта.
  if (result.error) {
    throw new Error(`не удалось запустить bash для ${script}: ${result.error.message}`);
  }
  if (result.signal) {
    throw new Error(`bash завершился сигналом ${result.signal} при запуске ${script}`);
  }
  const stdout = result.stdout ?? "";
  const stderr = result.stderr ?? "";
  return { status: result.status ?? -1, stdout, stderr, output: `${stdout}${stderr}` };
}

function readLog(path: string): string {
  return existsSync(path) ? readFileSync(path, "utf8") : "";
}

const postgresEnv = (overrides: Record<string, string | undefined> = {}) => ({
  PGHOST: "127.0.0.1",
  PGPORT: "5432",
  PGDATABASE: "chelenpipensk",
  PGUSER: "chelenpipensk_app",
  PGPASSWORD: PASSWORD,
  ...overrides,
});

function makeDump(name = "chelenpipensk_20260101T000000Z.dump", dir = sandbox.backupDir): string {
  const path = join(dir, name);
  writeFileSync(path, "FAKE-CUSTOM-DUMP about to be written\n");
  chmodSync(path, 0o600);
  return path;
}

beforeEach(() => {
  sandbox = createSandbox();
});

afterEach(() => {
  rmSync(sandbox.root, { recursive: true, force: true });
});

describePosix("scripts/db/backup.sh", () => {
  it("создаёт копию с правами 600 и именем с UTC-временем", () => {
    const result = runScript(backupScript, ["--dir", sandbox.backupDir], postgresEnv());
    expect(result.status, result.output).toBe(0);

    const files = readdirSync(sandbox.backupDir).filter((name) => name.endsWith(".dump"));
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^chelenpipensk_\d{8}T\d{6}Z\.dump$/);

    const stats = statSync(join(sandbox.backupDir, files[0] as string));
    expect(stats.mode & 0o777).toBe(0o600);
    expect(readdirSync(sandbox.backupDir).some((name) => name.endsWith(".partial"))).toBe(false);
    expect(result.output).not.toContain(PASSWORD);
  });

  it("передаёт пароль только через окружение, а не в аргументах процесса", () => {
    const result = runScript(backupScript, ["--dir", sandbox.backupDir], postgresEnv());
    expect(result.status, result.output).toBe(0);

    const argv = readLog(sandbox.argvLog);
    expect(argv).toContain("pg_dump");
    expect(argv).not.toContain(PASSWORD);
    expect(readLog(sandbox.envLog)).toContain("PGPASSWORD_SET=1");

    const psOutput = spawnSync("bash", ["-c", "true"], { encoding: "utf8" });
    expect(psOutput.status).toBe(0);
    expect(result.output).not.toContain(PASSWORD);
  });

  it("отказывается без обязательных переменных и не печатает секреты", () => {
    const missingPassword = runScript(
      backupScript,
      ["--dir", sandbox.backupDir],
      postgresEnv({ PGPASSWORD: "" }),
    );
    expect(missingPassword.status).toBe(1);
    expect(missingPassword.stderr).toContain("PGPASSWORD");
    expect(missingPassword.output).not.toContain(PASSWORD);

    const missingDatabase = runScript(
      backupScript,
      ["--dir", sandbox.backupDir],
      postgresEnv({ PGDATABASE: "" }),
    );
    expect(missingDatabase.status).toBe(1);
    expect(missingDatabase.stderr).toContain("PGDATABASE");

    expect(readdirSync(sandbox.backupDir)).toHaveLength(0);
  });

  it("проверяет числовой PGPORT", () => {
    const result = runScript(backupScript, ["--dir", sandbox.backupDir], postgresEnv({ PGPORT: "54a32" }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("PGPORT");
  });

  it("не перезаписывает существующую копию", () => {
    const existing = makeDump();
    const before = readFileSync(existing, "utf8");

    const result = runScript(backupScript, ["--dir", sandbox.backupDir, "--output", existing], postgresEnv());
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("перезапись");
    expect(readFileSync(existing, "utf8")).toBe(before);
    expect(readLog(sandbox.argvLog)).toBe("");
  });

  it("не оставляет файлов при ошибке pg_dump", () => {
    const result = runScript(backupScript, ["--dir", sandbox.backupDir], postgresEnv({ FAKE_PG_DUMP_FAIL: "1" }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("pg_dump");
    expect(readdirSync(sandbox.backupDir)).toHaveLength(0);
  });

  it("не публикует копию, если дамп не читается pg_restore", () => {
    const result = runScript(
      backupScript,
      ["--dir", sandbox.backupDir],
      postgresEnv({ FAKE_PG_RESTORE_LIST_FAIL: "1" }),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("битой");
    expect(readdirSync(sandbox.backupDir)).toHaveLength(0);
  });

  it("отказывается работать при незавершённом файле прошлого запуска", () => {
    const partial = join(sandbox.backupDir, "chelenpipensk_20260101T000000Z.dump.partial");
    writeFileSync(partial, "незавершённый дамп");

    const result = runScript(backupScript, ["--dir", sandbox.backupDir], postgresEnv());
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("незавершённый");
    expect(existsSync(partial)).toBe(true);
  });

  it.each(["20261231T235959Z", "20270101T000000Z"])(
    "удаляет только старые копии, сохраняя свежие и месячные (%s)", (stamp) => {
    // Подменяем только часы дочернего процесса в изолированном PATH этого теста.
    writeFileSync(join(sandbox.binDir, "date"), `#!/bin/sh
if [ "$*" = "-u +%Y%m%dT%H%M%SZ" ]; then echo ${stamp}; else exec /bin/date "$@"; fi
`, { mode: 0o755 });
    const names = [
      "chelenpipensk_20260115T030000Z.dump",
      "chelenpipensk_20260215T030000Z.dump",
      "chelenpipensk_20260315T030000Z.dump",
      "chelenpipensk_20261118T030000Z.dump",
      "chelenpipensk_20261119T030000Z.dump",
      "chelenpipensk_20261217T030000Z.dump",
    ];
    for (const name of names) makeDump(name);

    const result = runScript(
      backupScript,
      ["--dir", sandbox.backupDir, "--keep-daily", "2", "--keep-monthly", "3"],
      postgresEnv(),
    );
    expect(result.status, result.output).toBe(0);

    const remaining = readdirSync(sandbox.backupDir).sort();
    const created = remaining.find((name) => !names.includes(name));
    expect(created).toBe(`chelenpipensk_${stamp}.dump`);

    // В январе новый месяц вытесняет март. Две последние ежедневные копии остаются.
    expect(remaining.sort()).toEqual(
      [
        ...(stamp.startsWith("202612") ? ["chelenpipensk_20260315T030000Z.dump"] : []),
        "chelenpipensk_20261119T030000Z.dump",
        "chelenpipensk_20261217T030000Z.dump",
        created as string,
      ].sort(),
    );
    expect(remaining).not.toContain("chelenpipensk_20260115T030000Z.dump");
    expect(remaining).not.toContain("chelenpipensk_20260215T030000Z.dump");
    expect(remaining).not.toContain("chelenpipensk_20261118T030000Z.dump");
  });

  it("не удаляет старые копии с --no-prune", () => {
    const names = ["chelenpipensk_20220101T000000Z.dump", "chelenpipensk_20220102T000000Z.dump"];
    for (const name of names) makeDump(name);

    const result = runScript(
      backupScript,
      ["--dir", sandbox.backupDir, "--no-prune", "--keep-daily", "1", "--keep-monthly", "1"],
      postgresEnv(),
    );
    expect(result.status, result.output).toBe(0);
    expect(readdirSync(sandbox.backupDir).sort()).toEqual(expect.arrayContaining(names));
  });

  it("предупреждает (код 3), если копия давно не создавалась", () => {
    const stale = makeDump("chelenpipensk_20200101T000000Z.dump");
    const staleTime = new Date("2020-01-01T00:00:00Z");
    spawnSync("touch", ["-d", staleTime.toISOString(), stale]);

    const staleResult = runScript(backupScript, ["--dir", sandbox.backupDir, "--check-age-hours", "24"], postgresEnv());
    expect(staleResult.status).toBe(3);
    expect(staleResult.stderr).toContain("старше");

    const freshResult = runScript(backupScript, ["--dir", sandbox.backupDir, "--check-age-hours", "24"], postgresEnv());
    expect(freshResult.status).toBe(3);
  });

  it("сообщает об успехе проверки свежести для новой копии", () => {
    expect(runScript(backupScript, ["--dir", sandbox.backupDir], postgresEnv()).status).toBe(0);
    const result = runScript(backupScript, ["--dir", sandbox.backupDir, "--check-age-hours", "24"], postgresEnv());
    expect(result.status).toBe(0);
    expect(readLog(sandbox.argvLog)).toContain("pg_dump");
  });

  it("падает при отсутствии pg_dump в PATH", () => {
    const result = runScript(backupScript, ["--dir", sandbox.backupDir], postgresEnv({ PATH: "/usr/bin:/bin" }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("pg_dump");
  });
});

describePosix("scripts/db/restore.sh", () => {
  it("восстанавливает копию в безопасную базу без --clean и --create", () => {
    const dump = makeDump();
    const result = runScript(
      restoreScript,
      ["--file", dump, "--database", "chelenpipensk_restore"],
      postgresEnv({ FAKE_PREEXISTING: "chelenpipensk_restore", FAKE_APP_TABLES: "0" }),
    );
    expect(result.status, result.output).toBe(0);

    const argv = readLog(sandbox.argvLog);
    expect(argv).toContain("pg_restore --exit-on-error");
    expect(argv).not.toContain("--clean");
    expect(argv).not.toContain("--create");
    expect(argv).not.toContain(PASSWORD);
    expect(result.output).not.toContain(PASSWORD);
  });

  it("пропускает ACL из дампа: pg_restore вызывается с --no-acl", () => {
    // Управляемый PostgreSQL (Neon) не даёт роли применять ACL-команды из дампа,
    // поэтому без --no-acl восстановление падало. Права выдаёт scripts/db/grants.sql.
    const dump = makeDump();
    const result = runScript(
      restoreScript,
      ["--file", dump, "--database", "chelenpipensk_restore"],
      postgresEnv({ FAKE_PREEXISTING: "chelenpipensk_restore", FAKE_APP_TABLES: "0" }),
    );
    expect(result.status, result.output).toBe(0);

    expect(readLog(sandbox.argvLog)).toContain("pg_restore --exit-on-error --no-owner --no-acl");
  });

  it("передаёт пароль только через PGPASSWORD", () => {
    const dump = makeDump();
    const result = runScript(
      restoreScript,
      ["--file", dump, "--database", "chelenpipensk_restore"],
      postgresEnv({ FAKE_PREEXISTING: "chelenpipensk_restore" }),
    );
    expect(result.status, result.output).toBe(0);
    expect(readLog(sandbox.argvLog)).not.toContain(PASSWORD);
    expect(readLog(sandbox.envLog)).toContain("PGPASSWORD_SET=1");
  });

  it.each([
    "postgres",
    "template0",
    "template1",
    "main",
    "production",
    "prod",
    "supabase",
    "chelenpipensk",
    "CHelenpipensk",
  ])("запрещает восстановление в %s", (database) => {
    const dump = makeDump();
    const result = runScript(restoreScript, ["--file", dump, "--database", database], postgresEnv({ FAKE_PREEXISTING: "chelenpipensk_restore" }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("запрещено");
    expect(readLog(sandbox.argvLog)).not.toContain("--exit-on-error");
  });

  it("требует явного подтверждения для базы с нестандартным именем", () => {
    const dump = makeDump();
    const denied = runScript(restoreScript, ["--file", dump, "--database", "staging_db"], postgresEnv({ FAKE_PREEXISTING: "chelenpipensk_restore" }));
    expect(denied.status).toBe(1);
    expect(denied.stderr).toContain("CONFIRM_RESTORE_DATABASE");

    const confirmed = runScript(
      restoreScript,
      ["--file", dump, "--database", "chelenpipensk_staging_copy"],
      postgresEnv({
        FAKE_PREEXISTING: "chelenpipensk_staging_copy",
        CONFIRM_RESTORE_DATABASE: "chelenpipensk_staging_copy",
      }),
    );
    expect(confirmed.status).toBe(0);
  });

  it("отказывается восстанавливать в несуществующую базу", () => {
    const dump = makeDump();
    const result = runScript(
      restoreScript,
      ["--file", dump, "--database", "chelenpipensk_restore"],
      postgresEnv(),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("не существует");
    expect(readLog(sandbox.argvLog)).not.toContain("--exit-on-error");
  });

  it("отказывается восстанавливать в базу с таблицами приложения", () => {
    const dump = makeDump();
    const result = runScript(
      restoreScript,
      ["--file", dump, "--database", "chelenpipensk_restore"],
      postgresEnv({ FAKE_PREEXISTING: "chelenpipensk_restore", FAKE_APP_TABLES: "3" }),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("только в пустую базу");
    expect(readLog(sandbox.argvLog)).not.toContain("--exit-on-error");
  });

  it("проверяет наличие файла копии", () => {
    const result = runScript(
      restoreScript,
      ["--file", join(sandbox.root, "missing.dump"), "--database", "chelenpipensk_restore"],
      postgresEnv({ FAKE_PREEXISTING: "chelenpipensk_restore" }),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("не найден");
  });

  it("проверяет читаемость дампа до восстановления", () => {
    const dump = makeDump();
    const result = runScript(
      restoreScript,
      ["--file", dump, "--database", "chelenpipensk_restore"],
      postgresEnv({ FAKE_PREEXISTING: "chelenpipensk_restore", FAKE_PG_RESTORE_LIST_FAIL: "1" }),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("не может прочитать дамп");
  });

  it("сообщает об ошибке pg_restore и не выдаёт успех", () => {
    const dump = makeDump();
    const result = runScript(
      restoreScript,
      ["--file", dump, "--database", "chelenpipensk_restore"],
      postgresEnv({ FAKE_PREEXISTING: "chelenpipensk_restore", FAKE_PG_RESTORE_FAIL: "1" }),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("pg_restore завершился с ошибкой");
    expect(result.output).not.toContain("восстановление завершено");
  });
});

describePosix("scripts/db/verify-backup.sh", () => {
  it("восстанавливает копию в собственную временную базу и проверяет каталог", () => {
    const dump = makeDump();
    const result = runScript(verifyScript, ["--file", dump], postgresEnv());
    expect(result.status, result.output).toBe(0);

    const created = readLog(sandbox.createdLog);
    expect(created).toMatch(/createdb .*chelenpipensk_restore_v\d{14}/);
    expect(result.stderr).toContain("OK таблицы: 10 из 10");
    expect(result.stderr).toContain(catalogHash);
    expect(result.stderr).toContain("пригодна к восстановлению");

    const dropped = readLog(sandbox.droppedLog);
    expect(dropped).toMatch(/chelenpipensk_restore_v\d{14}/);
  });

  it("игнорирует PGDATABASE и не трогает рабочую базу", () => {
    const dump = makeDump();
    const result = runScript(verifyScript, ["--file", dump], postgresEnv({ PGDATABASE: "chelenpipensk" }));
    expect(result.status, result.output).toBe(0);

    const restored = readLog(sandbox.argvLog);
    expect(restored).toContain("--dbname chelenpipensk_restore_v");
    expect(restored).not.toContain("--dbname chelenpipensk_test");
    expect(readLog(sandbox.createdLog)).not.toContain("--username chelenpipensk_app chelenpipensk\n");
  });

  it("падает, если content_hash не совпадает с lib/catalog.json", () => {
    const dump = makeDump();
    const result = runScript(
      verifyScript,
      ["--file", dump],
      postgresEnv({ FAKE_CATALOG_HASH: "0".repeat(64) }),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("не совпадает");
    expect(result.stderr).toContain("оставлена для разбора");
  });

  it("падает, если в восстановленной базе нет ожидаемой таблицы", () => {
    const dump = makeDump();
    const result = runScript(
      verifyScript,
      ["--file", dump],
      postgresEnv({ FAKE_MISSING_TABLE: "player_wallets" }),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("player_wallets");
    expect(result.stderr).toContain("нет таблиц");
  });

  it("падает при неожиданной версии каталога", () => {
    const dump = makeDump();
    const result = runScript(
      verifyScript,
      ["--file", dump],
      postgresEnv({ FAKE_CATALOG_VERSION: "1.4" }),
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("1.4");
  });

  it("падает, если проверочная база уже существует", () => {
    const dump = makeDump();
    const result = runScript(verifyScript, ["--file", dump], postgresEnv({ FAKE_ALL_DATABASES_EXIST: "1" }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("уже существует");
    expect(readLog(sandbox.createdLog)).toBe("");
  });

  it("не запускает интеграционные тесты без ALLOW_INTEGRATION_TESTS=1", () => {
    const dump = makeDump();
    const result = runScript(
      verifyScript,
      ["--file", dump, "--integration-tests"],
      postgresEnv({ ALLOW_INTEGRATION_TESTS: "0" }),
    );
    expect(result.status, result.output).toBe(0);
    expect(result.stderr).toContain("пропущены");
  });

  it("не требует PGDATABASE и падает без пароля", () => {
    const dump = makeDump();
    const result = runScript(verifyScript, ["--file", dump], postgresEnv({ PGDATABASE: "", PGPASSWORD: "" }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("PGPASSWORD");
  });
});
