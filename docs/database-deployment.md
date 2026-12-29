# Развёртывание базы данных «ЧленПипенск»

> Для действующей базы 1.5 используйте [отдельный план](catalog-transition.md). Не запускайте здесь скрипты изменения старой роли.

Документ описывает два сценария работы с PostgreSQL и модель привилегий,
действующую на этом этапе (модель A):

- **с нуля** — `npm run db:deploy`: роли, миграции, права, сверка каталога;
- **в уже существующей базе** — `npm run db:apply-grants`: только роли и права,
  без миграций, DDL и удаления данных.

## Требования

- **PostgreSQL 16** — целевая версия; проверено в CI (`postgres:16`) и локально на 16.2.
- Минимально допустимая версия — 13 (используется `gen_random_uuid()` без расширения `pgcrypto`).
- **Суперпользователь не обязателен.** `db:deploy` и `db:apply-grants` выполняются
  ролью-владельцем базы (в Neon это владелец проекта). Если роль приложения ещё не
  создана, исполнителю нужно право `CREATEROLE` — роль создаётся сразу безопасной
  (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`). `SUPERUSER`
  требуется только чтобы снять небезопасные атрибуты с уже существующей роли.
  Приложение под ролью-исполнителем не работает.
- Node.js 22.12+ (скрипт развёртывания) **или** клиент `psql`.

## Что применяется

| Шаг | Файл | Идемпотентность |
|---|---|---|
| 1 | `scripts/db/roles.sql` | идемпотентно (создаёт роль `chelenpipensk_app` и приводит её атрибуты к целевым) |
| 2 | `supabase/migrations/202612150001_initial_game_core.sql` | **нет** (выполняется ровно один раз) |
| 3 | `supabase/migrations/202612160001_auth_rate_limits.sql` | **нет** (выполняется ровно один раз) |
| 4 | `supabase/migrations/202612170001_battle_sessions.sql` | **нет** (выполняется ровно один раз) |
| 5 | `supabase/migrations/202612230001_catalog_1_6.sql` | регистрация 1.6 |
| 6 | `supabase/migrations/202612290001_player_catalog_1_6.sql` | повторяемый перенос текущих данных |
| 7 | `scripts/db/grants.sql` | идемпотентно (права роли приложения) |
| 8 | проверка каталога | сравнивает `catalog_releases` с SHA-256 `lib/catalog.json` |

Порядок миграций задаётся именами файлов (`202612150001_…`, `202612160001_…`,
`202612170001_…`, `202612230001_…`, `202612290001_…`) и
фиксированным шаблоном `^\d{12}_[a-z0-9_]+\.sql$`. Любой файл, не подходящий под
шаблон, автоматическим развёртыванием **не применяется**.

> **`supabase/schema.sql` — устаревшая схема.** Она не применяется ни скриптом,
> ни тестами, и не должна применяться вручную: набор таблиц в ней другой
> (`cards`, `abilities`, `characters`, `game_events`, кошелёк с `tokens`).
> Актуальная схема — только `supabase/migrations/`.

## Сценарий 1. Развёртывание с нуля (`npm run db:deploy`)

Применяется к пустой базе: роли → миграции → права → сверка каталога.
На уже инициализированной базе команда останавливается до выполнения SQL.

### Вариант 1 — скрипт (рекомендуется)

```bash
# Роль-исполнитель: владелец базы (не приложение); суперпользователь не нужен.
export PGHOST=127.0.0.1 PGPORT=5432 PGDATABASE=chelenpipensk PGUSER=deployer PGPASSWORD=...
export CONFIRM_DB_DEPLOY=1      # обязательное явное подтверждение

npm run db:deploy
```

Скрипт: проверяет, что база пуста → создаёт роль → применяет миграции по порядку →
выдаёт права → сверяет версию и SHA-256 каталога. При любой ошибке он
завершается с ненулевым кодом и не продолжает шаги.

### Вариант 2 — вручную через psql

```bash
createdb -T template0 chelenpipensk          # пустая база, без объектов из template1; владелец — роль-исполнитель

psql -v ON_ERROR_STOP=1 -d chelenpipensk -f scripts/db/roles.sql
psql -v ON_ERROR_STOP=1 -d chelenpipensk -f supabase/migrations/202612150001_initial_game_core.sql
psql -v ON_ERROR_STOP=1 -d chelenpipensk -f supabase/migrations/202612160001_auth_rate_limits.sql
psql -v ON_ERROR_STOP=1 -d chelenpipensk -f supabase/migrations/202612170001_battle_sessions.sql
psql -v ON_ERROR_STOP=1 -d chelenpipensk -f supabase/migrations/202612230001_catalog_1_6.sql
psql -v ON_ERROR_STOP=1 -d chelenpipensk -f supabase/migrations/202612290001_player_catalog_1_6.sql
psql -v ON_ERROR_STOP=1 -d chelenpipensk -f scripts/db/grants.sql
```

## Сценарий 2. Роли и права в существующей базе (`npm run db:apply-grants`)

Для production-базы, которая уже развёрнута: команда приводит роль приложения
и её права к модели A, **не трогая схему и данные**.

```bash
# 1) Подключение владельцем базы (роль-исполнитель, не приложение; суперпользователь не нужен).
export PGHOST=… PGPORT=5432 PGDATABASE=… PGUSER=… PGPASSWORD=…

# 2) Явное подтверждение: команда меняет права существующей базы.
export CONFIRM_DB_GRANTS=1

npm run db:apply-grants
```

Что команда делает:

1. проверяет подключение и что фактическая база совпадает с `PGDATABASE`;
2. проверяет, что роль приложения можно развернуть безопасно: её ещё нет и у
   исполнителя есть `CREATEROLE`, либо она уже есть без `SUPERUSER`, `REPLICATION`
   и `BYPASSRLS` (снять их вправе только суперпользователь);
3. проверяет, что схема приложения уже развёрнута (все 13 таблиц на месте);
4. применяет `scripts/db/roles.sql`, затем `scripts/db/grants.sql`;
5. сверяет права роли: нужные выданы, лишние (`DELETE` на `players`,
   `UPDATE` на `catalog_releases`, `CREATE` на схему) отсутствуют.

Чего команда **не делает никогда**: не запускает миграции, не создаёт и не
изменяет таблицы, не удаляет данные, не вызывает `deployDatabase`.

Отказы (код возврата 1, текст в stderr):

| Ситуация | Сообщение |
|---|---|
| нет подтверждения | «требуется явное подтверждение CONFIRM_DB_GRANTS=1» |
| `PGDATABASE=postgres/template0/template1` | «служебная база PostgreSQL» |
| не заданы `PGHOST/PGPORT/PGDATABASE/PGUSER/PGPASSWORD` | перечисление отсутствующих переменных |
| база недоступна | «Не удалось подключиться к базе … под ролью …» |
| роль приложения отсутствует, у исполнителя нет `CREATEROLE` | «… не имеет права создавать роли (нужен CREATEROLE)» |
| роль приложения есть, но с `SUPERUSER`/`REPLICATION`/`BYPASSRLS`, а исполнитель не суперпользователь | «роль chelenpipensk_app уже существует с атрибутами …» |
| схема не развёрнута | «не содержит схемы приложения: отсутствуют таблицы …» |
| ошибка SQL | «Не удалось применить scripts/db/roles.sql: …» |

Успешный запуск печатает JSON без секретов:

```json
{
  "database": "chelenpipensk",
  "user": "postgres",
  "role": "chelenpipensk_app",
  "tables": ["auth_rate_limits", "battle_actions", "battle_rewards", "battle_sessions",
             "catalog_releases", "pack_openings", "pack_transactions", "player_collection",
             "player_deck_cards", "player_decks", "player_sessions", "player_wallets", "players"],
  "privilegesChecked": 20
}
```

Пароль роли приложения команда не запрашивает, не передаёт в SQL и не выводит —
ни в выводе, ни в сообщениях об ошибках.

### Пароль роли приложения

Пароль задаётся оператором и **не хранится в репозитории**:

```sql
ALTER ROLE chelenpipensk_app WITH PASSWORD '<значение из хранилища секретов>';
```

## Проверка после развёртывания

```sql
-- 13 таблиц схемы
SELECT table_name FROM information_schema.tables
 WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1;

-- Версия 1.6 и хеш каталога (должны совпасть с sha256sum lib/catalog.json)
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
- **`db:deploy`** обнаруживает уже инициализированную базу и останавливается
  **до** выполнения SQL с сообщением «База … уже содержит схему приложения».
  Для такой базы нужен `db:apply-grants`.
- **`roles.sql` и `grants.sql`** можно запускать повторно без последствий. `roles.sql` также
  исправляет роль, созданную ранее с другими атрибутами (например, без `LOGIN`), — но
  только те, что доступны не-суперпользователю. `SUPERUSER`, `REPLICATION` и
  `BYPASSRLS` снимает лишь суперпользователь: если роль ими обладает, а исполнитель —
  нет, скрипт останавливается с сообщением «Роль chelenpipensk_app небезопасна»,
  `DETAIL` с текущими атрибутами и `HINT` с командой для суперпользователя, и ничего
  не меняет.
- Изменение схемы на уже развёрнутой базе — **только новым файлом миграции**
  (`supabase/migrations/<timestamp>_<name>.sql`); существующие файлы не редактируются.

## Модель привилегий (модель A)

На этом этапе граница авторизации — серверный код приложения, а не RLS.

| Роль | Назначение | Права |
|---|---|---|
| владелец БД (в Neon — владелец проекта) | развёртывание, обслуживание | DDL, миграции, `CREATEROLE` (создание роли приложения); `SUPERUSER` не требуется; **не используется приложением** |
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
| `battle_sessions` | SELECT, INSERT, UPDATE | создание, ведение и завершение боя |
| `battle_actions` | SELECT, INSERT | журнал решений игрока и ответов ИИ |
| `battle_rewards` | SELECT, INSERT | выдача награды за бой (только добавление) |

RLS на игровых таблицах не включён, поэтому изоляция данных между игроками
обеспечивается только кодом (проверка сессии в route handlers). Это осознанное
решение этапа; переход к RLS — отдельный этап, требующий новых миграций.

## Что делать нельзя

- Применять `supabase/schema.sql`.
- Редактировать уже применённые миграции.
- Подключать приложение под `postgres`/`superuser` — production работает только под `chelenpipensk_app`.
- Запускать `db:apply-grants` против служебных баз (`postgres`, `template0`, `template1`).
- Передавать пароль роли в командной строке или в отчётах; для подключения используются
  переменные окружения, а сообщения команд не содержат пароль.
- Хранить пароль роли в репозитории или в переменных `NEXT_PUBLIC_*`.

## Резервное копирование и восстановление

Развёртывание и копирование — разные операции. Копия создаётся `scripts/db/backup.sh`
(`pg_dump -Fc`), проверяется восстановлением в отдельную временную базу
`scripts/db/verify-backup.sh` и восстанавливается `scripts/db/restore.sh` только в
заранее созданную пустую базу `chelenpipensk_restore*`. Восстановление в рабочую
базу скрипт не выполняет: production-подобные имена (`chelenpipensk`, `postgres`,
`production`, `prod`, `supabase`, `template*`, `main`) запрещены.

Пошаговые инструкции, примеры ежедневной автоматизации, права доступа и действия
при ошибках — в [`docs/database-backup.md`](./database-backup.md).

Как бесплатно опубликовать игру (Vercel + Neon либо домашний компьютер с
Tailscale) — в [`docs/deployment.md`](./deployment.md). В управляемом
PostgreSQL (Neon) нет суперпользователя, поэтому там используется штатный путь:
`npm run db:deploy` выполняется владельцем проекта (у него есть `CREATEROLE`, роль
приложения создаётся сразу безопасной), а `npm run db:apply-grants` приводит права
уже существующей базы.

## Переменные окружения приложения

```
PGHOST=…
PGPORT=5432
PGDATABASE=…
PGUSER=chelenpipensk_app
PGPASSWORD=…
```

`lib/db.ts` требует все пять переменных и не запускается без них.
