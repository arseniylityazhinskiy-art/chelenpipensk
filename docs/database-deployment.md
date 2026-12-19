# Развёртывание базы данных «ЧленПипенск»

Документ описывает воспроизводимое развёртывание схемы PostgreSQL с нуля
и модель привилегий, действующую на этом этапе (модель A).

## Требования

- **PostgreSQL 16** — целевая версия; проверено в CI (`postgres:16`) и локально на 16.2.
- Минимально допустимая версия — 13 (используется `gen_random_uuid()` без расширения `pgcrypto`).
- Для первичного развёртывания нужна роль `superuser`: скрипт создаёт роль приложения и приводит её атрибуты.
- Node.js 22.12+ (скрипт развёртывания) **или** клиент `psql`.

## Что применяется

| Шаг | Файл | Идемпотентность |
|---|---|---|
| 1 | `scripts/db/roles.sql` | идемпотентно (создаёт роль `chelenpipensk_app` и приводит её атрибуты к целевым) |
| 2 | `supabase/migrations/202612150001_initial_game_core.sql` | **нет** (выполняется ровно один раз) |
| 3 | `supabase/migrations/202612160001_auth_rate_limits.sql` | **нет** (выполняется ровно один раз) |
| 4 | `scripts/db/grants.sql` | идемпотентно (права роли приложения) |
| 5 | проверка каталога | сравнивает `catalog_releases` с SHA-256 `lib/catalog.json` |

Порядок миграций задаётся именами файлов (`202612150001_…`, `202612160001_…`) и
фиксированным шаблоном `^\d{12}_[a-z0-9_]+\.sql$`. Любой файл, не подходящий под
шаблон, автоматическим развёртыванием **не применяется**.

> **`supabase/schema.sql` — устаревшая схема.** Она не применяется ни скриптом,
> ни тестами, и не должна применяться вручную: набор таблиц в ней другой
> (`cards`, `abilities`, `characters`, `game_events`, кошелёк с `tokens`).
> Актуальная схема — только `supabase/migrations/`.

## Порядок действий

### Вариант 1 — скрипт (рекомендуется)

```bash
# Роль-исполнитель с CREATEROLE (не приложение).
export PGHOST=127.0.0.1 PGPORT=5432 PGDATABASE=chelenpipensk PGUSER=deployer PGPASSWORD=...
export CONFIRM_DB_DEPLOY=1      # обязательное явное подтверждение

npm run db:deploy
```

Скрипт: проверяет, что база пуста → создаёт роль → применяет миграции по порядку →
выдаёт права → сверяет версию и SHA-256 каталога. При любой ошибке он
завершается с ненулевым кодом и не продолжает шаги.

### Вариант 2 — вручную через psql

```bash
createdb -T template0 chelenpipensk          # пустая база, без объектов из template1

psql -v ON_ERROR_STOP=1 -d chelenpipensk -f scripts/db/roles.sql
psql -v ON_ERROR_STOP=1 -d chelenpipensk -f supabase/migrations/202612150001_initial_game_core.sql
psql -v ON_ERROR_STOP=1 -d chelenpipensk -f supabase/migrations/202612160001_auth_rate_limits.sql
psql -v ON_ERROR_STOP=1 -d chelenpipensk -f scripts/db/grants.sql
```

### Пароль роли приложения

Пароль задаётся оператором и **не хранится в репозитории**:

```sql
ALTER ROLE chelenpipensk_app WITH PASSWORD '<значение из хранилища секретов>';
```

## Проверка после развёртывания

```sql
-- 10 таблиц схемы
SELECT table_name FROM information_schema.tables
 WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1;

-- Версия и хеш каталога (должны совпасть с sha256sum lib/catalog.json)
SELECT version, source, content_hash FROM public.catalog_releases;

-- Атрибуты роли приложения: superuser/createdb/createrole/bypassrls должны быть false
SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls
  FROM pg_roles WHERE rolname = 'chelenpipensk_app';

-- Права: чтение да, удаление журнала — нет
SELECT has_table_privilege('chelenpipensk_app', 'public.players', 'SELECT')          AS players_select,
       has_table_privilege('chelenpipensk_app', 'public.pack_transactions', 'DELETE') AS transactions_delete;
```

## Повторный запуск

- **Миграции не идемпотентны.** Повторное применение завершается ошибкой
  `42P07` (`relation "players" already exists`). Это ожидаемое поведение:
  так исключается незаметное расхождение схем.
- **Скрипт развёртывания** обнаруживает уже инициализированную базу и
  останавливается **до** выполнения SQL с сообщением
  «База … уже содержит схему приложения».
- **`roles.sql` и `grants.sql`** можно запускать повторно без последствий. `roles.sql` также
  исправляет роль, созданную ранее с другими атрибутами (например, без `LOGIN`).
- Изменение схемы на уже развёрнутой базе — **только новым файлом миграции**
  (`supabase/migrations/<timestamp>_<name>.sql`); существующие файлы не редактируются.

## Модель привилегий (модель A)

На этом этапе граница авторизации — серверный код приложения, а не RLS.

| Роль | Назначение | Права |
|---|---|---|
| владелец БД / `superuser` | развёртывание, обслуживание | DDL, миграции; **не используется приложением** |
| `chelenpipensk_app` | работающее приложение (`PGUSER`) | `USAGE` на `public`; DML по таблицам приложения; без DDL, без `CREATEDB`/`CREATEROLE`, без `BYPASSRLS` |

Права роли приложения (`scripts/db/grants.sql`) выведены из фактических запросов:

| Таблица | Права | Почему |
|---|---|---|
| `players` | SELECT, INSERT, UPDATE | upsert игрока при входе |
| `player_sessions` | SELECT, INSERT, UPDATE | создание, чтение, отзыв сессии |
| `player_collection` | SELECT, INSERT, UPDATE | выдача карт, чтение коллекции |
| `player_decks` | SELECT, INSERT, UPDATE | создание и обновление колоды |
| `player_deck_cards` | SELECT, INSERT, DELETE | состав колоды |
| `player_wallets` | SELECT, INSERT, UPDATE | остаток наборов |
| `pack_openings` | SELECT, INSERT | история открытий |
| `pack_transactions` | SELECT, INSERT | журнал операций |
| `catalog_releases` | SELECT | проверка состояния в `/api/db-check` |
| `auth_rate_limits` | SELECT, INSERT, UPDATE, DELETE | счётчики попыток входа |

RLS на игровых таблицах не включён, поэтому изоляция данных между игроками
обеспечивается только кодом (проверка сессии в route handlers). Это осознанное
решение этапа; переход к RLS — отдельный этап, требующий новых миграций.

## Что делать нельзя

- Применять `supabase/schema.sql`.
- Редактировать уже применённые миграции.
- Подключать приложение под `postgres`/`superuser` — production работает только под `chelenpipensk_app`.
- Хранить пароль роли в репозитории или в переменных `NEXT_PUBLIC_*`.

## Переменные окружения приложения

```
PGHOST=…
PGPORT=5432
PGDATABASE=…
PGUSER=chelenpipensk_app
PGPASSWORD=…
```

`lib/db.ts` требует все пять переменных и не запускается без них.
