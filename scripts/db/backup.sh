#!/usr/bin/env bash
#
# Резервная копия базы «ЧленПипенск» в формате custom (pg_dump -Fc).
#
# Примеры:
#   PGHOST=127.0.0.1 PGPORT=5432 PGDATABASE=chelenpipensk PGUSER=... PGPASSWORD=... \
#     scripts/db/backup.sh
#   BACKUP_DIR=/var/backups/chelenpipensk scripts/db/backup.sh --keep-daily 7 --keep-monthly 12
#   scripts/db/backup.sh --check-age-hours 26   # для мониторинга расписания
#
# Пароль передаётся только через переменную PGPASSWORD: она уже есть в
# окружении, поэтому в аргументах pg_dump пароля нет и он не попадает в `ps`.
set -euo pipefail
umask 077

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/db/lib/guards.sh
source "$script_dir/lib/guards.sh"

backup_dir="${BACKUP_DIR:-/var/backups/chelenpipensk}"
output_path=""
keep_daily="${KEEP_DAILY:-7}"
keep_monthly="${KEEP_MONTHLY:-12}"
do_prune=1
check_age_hours=""

usage() {
    cat <<'USAGE'
Использование: scripts/db/backup.sh [параметры]

  --dir DIR             каталог для копий (по умолчанию $BACKUP_DIR или /var/backups/chelenpipensk)
  --output FILE         точный путь файла (по умолчанию DIR/<база>_<UTC-время>.dump)
  --keep-daily N        сколько последних ежедневных копий хранить (по умолчанию 7)
  --keep-monthly N      сколько последних месячных копий хранить (по умолчанию 12)
  --no-prune            не удалять старые копии
  --check-age-hours N   только проверить, что свежая копия не старше N часов
  -h, --help            показать эту справку

Обязательные переменные: PGHOST PGPORT PGDATABASE PGUSER PGPASSWORD.
USAGE
}

while [ $# -gt 0 ]; do
    case "$1" in
        --dir) backup_dir="${2:?--dir требует значение}"; shift 2 ;;
        --output) output_path="${2:?--output требует значение}"; shift 2 ;;
        --keep-daily) keep_daily="${2:?--keep-daily требует значение}"; shift 2 ;;
        --keep-monthly) keep_monthly="${2:?--keep-monthly требует значение}"; shift 2 ;;
        --no-prune) do_prune=0; shift ;;
        --check-age-hours) check_age_hours="${2:?--check-age-hours требует значение}"; shift 2 ;;
        -h|--help) usage; exit 0 ;;
        *) usage >&2; fail "неизвестный параметр: $1" ;;
    esac
done

require_command pg_dump
require_command pg_restore

newest_backup() {
    find "$backup_dir" -maxdepth 1 -type f -name '*.dump' -print 2>/dev/null | sort -r | head -n 1
}

# Проверка расписания для мониторинга: 0 — всё хорошо, 3 — копия устарела.
if [ -n "$check_age_hours" ]; then
    case "$check_age_hours" in
        ''|*[!0-9]*) fail "--check-age-hours ожидает целое число часов" ;;
    esac
    [ -d "$backup_dir" ] || fail "каталог резервных копий не найден: $backup_dir"
    newest="$(newest_backup)"
    [ -n "$newest" ] || fail "в каталоге $backup_dir нет ни одной резервной копии"

    age_seconds=$(( $(date -u +%s) - $(date -u -r "$newest" +%s) ))
    if [ "$age_seconds" -gt $(( check_age_hours * 3600 )) ]; then
        warn "последняя резервная копия старше ${check_age_hours} ч: $(basename "$newest")"
        exit 3
    fi
    log "последняя резервная копия свежая: $(basename "$newest")"
    exit 0
fi

require_postgres_env
require_env PGDATABASE

sanitized_database="$(printf '%s' "${PGDATABASE:-}" | tr -c 'A-Za-z0-9_.-' '_')"
if [ -z "$output_path" ]; then
    output_path="$backup_dir/${sanitized_database}_$(date -u +%Y%m%dT%H%M%SZ).dump"
fi

partial_path="${output_path}.partial"

mkdir -p "$backup_dir"
chmod 700 "$backup_dir" 2>/dev/null || warn "не удалось выставить права 700 на $backup_dir"

if [ -e "$output_path" ]; then
    fail "файл уже существует, перезапись запрещена: $output_path"
fi
stale_partial="$(find "$backup_dir" -maxdepth 1 -type f -name '*.dump.partial' -print 2>/dev/null | head -n 1)"
if [ -n "$stale_partial" ]; then
    fail "найден незавершённый файл прошлого запуска, удалите его вручную: $stale_partial"
fi

cleanup_partial() {
    if [ -e "$partial_path" ]; then
        rm -f -- "$partial_path" && log "незавершённый файл удалён"
    fi
}
trap cleanup_partial EXIT

log "создание резервной копии базы $PGDATABASE на $PGHOST:$PGPORT под ролью $PGUSER"

if ! pg_dump \
    --format=custom \
    --no-password \
    --no-owner \
    --host "$PGHOST" \
    --port "$PGPORT" \
    --username "$PGUSER" \
    --dbname "$PGDATABASE" \
    --file "$partial_path"; then
    fail "pg_dump завершился с ошибкой, резервная копия не создана"
fi

[ -s "$partial_path" ] || fail "pg_dump создал пустой файл"
chmod 600 "$partial_path"

# Дамп обязан читаться: проверяем оглавление до переименования в финальное имя.
if ! pg_restore --list "$partial_path" > /dev/null; then
    fail "pg_restore не смог прочитать созданный дамп — копия признана битой"
fi

mv -- "$partial_path" "$output_path"
chmod 600 "$output_path"
trap - EXIT

checksum="$(sha256sum "$output_path" | cut -d' ' -f1)"
size_bytes="$(wc -c < "$output_path" | tr -d ' ')"
log "резервная копия создана: $output_path (${size_bytes} байт, sha256 ${checksum})"

backup_month_of() {
    basename "$1" | sed -nE 's/.*_([0-9]{4})([0-9]{2})[0-9]{2}T.*/\1-\2/p' ||
        true
}

prune_old_backups() {
    local dir="$1" daily_limit="$2" monthly_limit="$3" current="$4"
    local files=() file month keep is_kept kept=() to_delete=() kept_months="" months_seen=0
    mapfile -t files < <(find "$dir" -maxdepth 1 -type f -name '*.dump' -print | sort -r)
    [ ${#files[@]} -gt 0 ] || return 0

    # 1. Последние N копий (ежедневный набор).
    for file in "${files[@]:0:daily_limit}"; do
        kept+=("$file")
        month="$(backup_month_of "$file")"
        [ -n "$month" ] && kept_months="$kept_months $month"
    done

    # 2. По одной самой свежей копии за каждый из последних N месяцев.
    # Считаем месяцы, уже покрытые ежедневным набором, чтобы лимит не
    # расходовался на месяц, который и так сохранён.
    months_seen="$(printf '%s\n' $kept_months | sort -u | wc -l | tr -d ' ')"
    for file in "${files[@]}"; do
        month="$(backup_month_of "$file")"
        [ -n "$month" ] || continue
        case " $kept_months " in *" $month "*) continue ;; esac
        kept_months="$kept_months $month"
        kept+=("$file")
        months_seen=$(( months_seen + 1 ))
        [ "$months_seen" -ge "$monthly_limit" ] && break
    done

    # 3. Всё остальное, кроме только что созданной копии, удаляется.
    for file in "${files[@]}"; do
        is_kept=0
        for keep in "${kept[@]}"; do
            if [ "$file" = "$keep" ]; then is_kept=1; break; fi
        done
        [ "$is_kept" -eq 1 ] && continue
        [ "$file" = "$current" ] && continue
        to_delete+=("$file")
    done

    for file in "${to_delete[@]}"; do
        rm -f -- "$file" && log "удалена старая копия: $(basename "$file")"
    done
}

if [ "$do_prune" -eq 1 ]; then
    prune_old_backups "$backup_dir" "$keep_daily" "$keep_monthly" "$output_path"
fi

log "готово: $output_path"
