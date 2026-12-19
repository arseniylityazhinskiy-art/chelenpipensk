#!/usr/bin/env bash
#
# Проверка резервной копии: дамп читается, восстанавливается в отдельную
# временную базу, там появляются все таблицы, а каталог совпадает с
# lib/catalog.json по SHA-256 (catalog_releases.content_hash).
#
# Пример:
#   PGHOST=127.0.0.1 PGPORT=5432 PGUSER=postgres PGPASSWORD=... \
#     scripts/db/verify-backup.sh --file /var/backups/chelenpipensk/chelenpipensk_20261219T074500Z.dump
#
# База восстановления создаётся и удаляется этим скриптом, имя всегда
# chelenpipensk_restore_v<UTC-время>. Production-база не используется.
set -euo pipefail
umask 077

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repository_root="$(cd "$script_dir/../.." && pwd)"
# shellcheck source=scripts/db/lib/guards.sh
source "$script_dir/lib/guards.sh"

dump_path=""
keep_database=0
run_integration_tests=0

usage() {
    cat <<'USAGE'
Использование: scripts/db/verify-backup.sh --file DUMP [параметры]

  --file FILE             резервная копия для проверки, обязательна
  --keep                  не удалять проверочную базу после проверки
  --integration-tests     дополнительно запустить интеграционные тесты
                          (только при ALLOW_INTEGRATION_TESTS=1)
  -h, --help              показать эту справку

Обязательные переменные: PGHOST PGPORT PGUSER PGPASSWORD.
PGDATABASE не используется: скрипт создаёт собственную временную базу.
USAGE
}

while [ $# -gt 0 ]; do
    case "$1" in
        --file) dump_path="${2:?--file требует значение}"; shift 2 ;;
        --keep) keep_database=1; shift ;;
        --integration-tests) run_integration_tests=1; shift ;;
        -h|--help) usage; exit 0 ;;
        -*) usage >&2; fail "неизвестный параметр: $1" ;;
        *) if [ -z "$dump_path" ]; then dump_path="$1"; shift; else fail "лишний аргумент: $1"; fi ;;
    esac
done

[ -n "$dump_path" ] || { usage >&2; fail "не указан файл резервной копии (--file)"; }

require_command pg_restore
require_command psql
require_command createdb
require_command dropdb
require_command sha256sum
require_postgres_env

[ -f "$dump_path" ] || fail "файл резервной копии не найден: $dump_path"
[ -s "$dump_path" ] || fail "файл резервной копии пустой: $dump_path"

log "проверка оглавления дампа: $dump_path"
pg_restore --list "$dump_path" > /dev/null || fail "pg_restore не может прочитать дамп: $dump_path"

verify_database="chelenpipensk_restore_v$(date -u +%Y%m%d%H%M%S)"
[ ${#verify_database} -le 40 ] || verify_database="chelenpipensk_restore_v$(date -u +%H%M%S)"

if database_exists "$verify_database"; then
    fail "проверочная база $verify_database уже существует — повторите запуск позже"
fi

cleanup() {
    local exit_code=$?
    if [ "$keep_database" -eq 0 ] && [ "$exit_code" -ne 0 ]; then
        warn "проверочная база оставлена для разбора: $verify_database (удалить: dropdb $verify_database)"
        return
    fi
    if [ "$keep_database" -eq 0 ]; then
        dropdb --no-password --host "$PGHOST" --port "$PGPORT" --username "$PGUSER" "$verify_database" \
            && log "проверочная база удалена: $verify_database"
    else
        log "проверочная база сохранена: $verify_database"
    fi
}
trap cleanup EXIT

log "создание проверочной базы: $verify_database"
createdb --no-password --host "$PGHOST" --port "$PGPORT" --username "$PGUSER" "$verify_database" \
    || fail "не удалось создать проверочную базу $verify_database"

"$script_dir/restore.sh" --file "$dump_path" --database "$verify_database"

log "проверка таблиц в восстановленной базе"
missing_tables=""
restored_tables=0
for table in $EXPECTED_TABLES; do
    if table_exists "$verify_database" "$table"; then
        restored_tables=$(( restored_tables + 1 ))
    else
        missing_tables="$missing_tables $table"
    fi
done
[ -z "$missing_tables" ] || fail "в восстановленной базе нет таблиц:$missing_tables"
log "OK таблицы: $restored_tables из $(printf '%s' "$EXPECTED_TABLES" | wc -w | tr -d ' ')"

log "проверка каталога и content_hash"
catalog_version="$(psql_scalar "$verify_database" "SELECT version FROM public.catalog_releases ORDER BY created_at DESC, version DESC LIMIT 1")"
[ -n "$catalog_version" ] || fail "в таблице catalog_releases нет ни одной записи"
[ "$catalog_version" = "1.5" ] || fail "неожиданная версия каталога: $catalog_version (ожидается 1.5)"

restored_hash="$(psql_scalar "$verify_database" "SELECT content_hash FROM public.catalog_releases WHERE version = '1.5'")"
expected_hash="$(catalog_sha256 "$repository_root")"
[ -n "$restored_hash" ] || fail "у каталога 1.5 нет content_hash"
if [ "$restored_hash" != "$expected_hash" ]; then
    fail "content_hash восстановленного каталога ($restored_hash) не совпадает с lib/catalog.json ($expected_hash)"
fi
log "OK каталог $catalog_version, content_hash $restored_hash совпадает с lib/catalog.json"

players_count="$(psql_scalar "$verify_database" "SELECT count(*) FROM public.players")"
log "строк в players: ${players_count:-0} (значение не проверяется: пустая база тоже допустима)"

if [ "$run_integration_tests" -eq 1 ]; then
    if [ "${ALLOW_INTEGRATION_TESTS:-}" != "1" ]; then
        warn "ALLOW_INTEGRATION_TESTS != 1 — интеграционные тесты пропущены"
    else
        log "запуск интеграционных тестов приложения"
        # Тесты используют собственную одноразовую базу chelenpipensk_test* и
        # пересоздают её; восстановленную базу они не трогают.
        ( cd "$repository_root" && npm run test:integration ) \
            || fail "интеграционные тесты после восстановления завершились ошибкой"
        log "OK интеграционные тесты пройдены"
    fi
fi

log "ИТОГ: резервная копия пригодна к восстановлению: $(basename "$dump_path")"
