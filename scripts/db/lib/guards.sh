#!/usr/bin/env bash
# Общие проверки для backup.sh, restore.sh и verify-backup.sh.
#
# Файл подключается через `source` и сам по себе ничего не выполняет.
# Здесь нет работы с паролем: он всегда берётся из переменной PGPASSWORD,
# которую утилиты PostgreSQL читают сами, поэтому в аргументах командной
# строки пароль не появляется.

# Базы, восстановление в которые запрещено всегда.
FORBIDDEN_DATABASE_NAMES="postgres template0 template1 main production prod supabase chelenpipensk"

# Разрешённое имя базы для восстановления: chelenpipensk_restore[_suffix].
SAFE_RESTORE_DATABASE_PATTERN='^chelenpipensk_restore(_[a-z0-9]{1,24})?$'

# Таблицы, которые обязаны появиться в восстановленной базе.
EXPECTED_TABLES="players player_sessions player_collection player_decks player_deck_cards player_wallets pack_openings pack_transactions catalog_releases auth_rate_limits"

log() {
    printf '[%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2
}

fail() {
    printf '[%s] ОШИБКА: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2
    exit 1
}

warn() {
    printf '[%s] ВНИМАНИЕ: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2
}

require_command() {
    command -v "$1" >/dev/null 2>&1 || fail "не найдена утилита $1 — установите клиент PostgreSQL"
}

require_env() {
    local missing=() name
    for name in "$@"; do
        if [ -z "${!name:-}" ]; then missing+=("$name"); fi
    done
    if [ ${#missing[@]} -gt 0 ]; then
        fail "не заданы обязательные переменные окружения: ${missing[*]}"
    fi
}

require_postgres_env() {
    require_env PGHOST PGPORT PGUSER PGPASSWORD
    case "$PGPORT" in
        ''|*[!0-9]*) fail "PGPORT должен быть целым числом" ;;
    esac
    if [ "$PGPORT" -lt 1 ] || [ "$PGPORT" -gt 65535 ]; then
        fail "PGPORT должен быть в диапазоне 1..65535"
    fi
}

# Имя базы, в которое восстановление запрещено при любых подтверждениях.
is_forbidden_database() {
    local candidate forbidden
    candidate="$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]')"
    for forbidden in $FORBIDDEN_DATABASE_NAMES; do
        if [ "$candidate" = "$forbidden" ]; then return 0; fi
    done
    return 1
}

is_safe_restore_database() {
    printf '%s' "$1" | grep -Eq "$SAFE_RESTORE_DATABASE_PATTERN"
}

# Простой запрос psql: `${db} → одна строка без форматирования`.
psql_scalar() {
    local database="$1" sql="$2"
    psql --no-password --no-psqlrc --quiet --tuples-only --no-align \
        --host "$PGHOST" --port "$PGPORT" --username "$PGUSER" \
        --dbname "$database" --command "$sql"
}

database_exists() {
    local database="$1" result
    result="$(psql_scalar postgres "SELECT 1 FROM pg_database WHERE datname = '${database//\'/\'\'}'")" || return 2
    [ "$result" = "1" ]
}

# Есть ли в базе таблицы приложения: восстановление допускается только в пустую.
database_has_app_tables() {
    local database="$1" result
    result="$(psql_scalar "$database" \
        "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('players', 'catalog_releases', 'player_sessions')")" || return 2
    [ "${result:-0}" != "0" ]
}

table_exists() {
    local database="$1" table="$2" result
    result="$(psql_scalar "$database" "SELECT to_regclass('public.$table') IS NOT NULL")" || return 2
    [ "$result" = "t" ]
}

catalog_sha256() {
    local repository_root="$1" file="$repository_root/lib/catalog.json"
    [ -f "$file" ] || fail "не найден файл каталога $file"
    sha256sum "$file" | cut -d' ' -f1
}
