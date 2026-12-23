#!/usr/bin/env bash
#
# Восстановление базы «ЧленПипенск» из резервной копии (pg_restore).
#
# Восстанавливать можно только в заранее созданную отдельную пустую базу.
# Production-подобные имена запрещены всегда; прочие имена требуют явного
# подтверждения CONFIRM_RESTORE_DATABASE=<имя базы>.
#
# Примеры:
#   createdb --host 127.0.0.1 --port 5432 --username postgres chelenpipensk_restore
#   PGHOST=127.0.0.1 PGPORT=5432 PGUSER=postgres PGPASSWORD=... \
#     scripts/db/restore.sh --file /var/backups/chelenpipensk/chelenpipensk_20261219T074500Z.dump \
#       --database chelenpipensk_restore
#
# Пароль передаётся только через PGPASSWORD: в аргументах pg_restore его нет.
set -euo pipefail
umask 077

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/db/lib/guards.sh
source "$script_dir/lib/guards.sh"

dump_path=""
target_database="${PGDATABASE:-}"
skip_verify=0

usage() {
    cat <<'USAGE'
Использование: scripts/db/restore.sh --file DUMP [параметры]

  --file FILE        путь к резервной копии (.dump), обязателен
  --database NAME    целевая база (по умолчанию $PGDATABASE)
  --no-verify        не проверять оглавление дампа перед восстановлением
  -h, --help         показать эту справку

Обязательные переменные: PGHOST PGPORT PGUSER PGPASSWORD (и PGDATABASE,
если не задан --database).

Целевая база должна существовать, быть пустой и иметь имя
chelenpipensk_restore[_suffix]. Для других имён нужен явный
CONFIRM_RESTORE_DATABASE=<имя базы>, кроме запрещённых имён
(postgres, template*, main, production, prod, supabase, chelenpipensk).
USAGE
}

while [ $# -gt 0 ]; do
    case "$1" in
        --file) dump_path="${2:?--file требует значение}"; shift 2 ;;
        --database) target_database="${2:?--database требует значение}"; shift 2 ;;
        --no-verify) skip_verify=1; shift ;;
        -h|--help) usage; exit 0 ;;
        -*) usage >&2; fail "неизвестный параметр: $1" ;;
        *) if [ -z "$dump_path" ]; then dump_path="$1"; shift; else fail "лишний аргумент: $1"; fi ;;
    esac
done

[ -n "$dump_path" ] || { usage >&2; fail "не указан файл резервной копии (--file)"; }
[ -n "$target_database" ] || { usage >&2; fail "не указана целевая база (--database или PGDATABASE)"; }

require_command pg_restore
require_command psql
require_postgres_env

lower_target="$(printf '%s' "$target_database" | tr '[:upper:]' '[:lower:]')"
if is_forbidden_database "$lower_target"; then
    fail "восстановление в базу '$lower_target' запрещено: это production-подобное имя"
fi

if ! is_safe_restore_database "$lower_target"; then
    if [ "${CONFIRM_RESTORE_DATABASE:-}" != "$target_database" ]; then
        fail "для базы '$target_database' требуется явное подтверждение CONFIRM_RESTORE_DATABASE=$target_database"
    fi
    warn "подтверждено восстановление в базу с нестандартным именем: $target_database"
fi

[ -f "$dump_path" ] || fail "файл резервной копии не найден: $dump_path"
[ -s "$dump_path" ] || fail "файл резервной копии пустой: $dump_path"
[ -r "$dump_path" ] || fail "файл резервной копии недоступен для чтения: $dump_path"

if [ "$skip_verify" -eq 0 ]; then
    pg_restore --list "$dump_path" > /dev/null || fail "pg_restore не может прочитать дамп: $dump_path"
fi

if ! database_exists "$lower_target"; then
    fail "база '$lower_target' не существует — создайте отдельную пустую базу заранее (createdb)"
fi

if database_has_app_tables "$lower_target"; then
    fail "база '$lower_target' уже содержит таблицы приложения — восстановление только в пустую базу"
fi

log "восстановление $dump_path → база $target_database на $PGHOST:$PGPORT под ролью $PGUSER"

# --clean и --create не используются: база пустая и создана оператором.
# --no-acl обязателен: в управляемом PostgreSQL (Neon) роль не владеет объектами
# и не может применить ACL-команды из дампа (GRANT/REVOKE владельцу), из-за чего
# восстановление падало. Права после восстановления выдаёт scripts/db/grants.sql.
if ! pg_restore \
    --exit-on-error \
    --no-owner \
    --no-acl \
    --no-password \
    --host "$PGHOST" \
    --port "$PGPORT" \
    --username "$PGUSER" \
    --dbname "$target_database" \
    "$dump_path"; then
    fail "pg_restore завершился с ошибкой; проверьте базу '$target_database' и повторите в новую пустую базу"
fi

log "восстановление завершено: $target_database"
log "проверка целостности: scripts/db/verify-backup.sh --file $dump_path"
