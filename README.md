# ЧленПипенск («НАШИ ЛЮДИ») — Telegram Mini App

Коллекционная карточная игра для своей компании: интерфейс открывается внутри
Telegram как Mini App, все игровые решения принимает сервер, состояние хранится
в PostgreSQL.

- Каталог **v1.5**: 16 персонажей, 80 карт, 5 редкостей с шансами выпадения
  **50 / 25 / 15 / 8 / 2 %** (`lib/catalog.json` — источник истины).
- Серверная авторизация Telegram (`initData` с проверкой подписи), серверная
  экономика, открытие наборов, коллекция и колоды.

## Стек

| Слой | Что используется |
|---|---|
| Фронтенд и сервер | **Next.js 16.5.1** (App Router, Turbopack), React 19, TypeScript |
| База данных | **PostgreSQL 16** (целевая версия), доступ через драйвер **`pg`** — без ORM и без Supabase SDK |
| Авторизация | Telegram WebApp `initData`: HMAC-подпись проверяется на сервере, сессия — в cookie `__Host-nashi_ludi_session` |
| Лимиты запросов | Таблица `auth_rate_limits` (HMAC-ключи, окно 10 минут) |
| Хостинг | **Vercel Hobby** (serverless, Node.js runtime) + **Neon Free** (PostgreSQL с TLS) |
| Runtime | **Node.js 22** (`.nvmrc` = `22`; в `engines` — `^22.12.0` или новее) |
| CI | GitHub Actions: lint, typecheck, unit-тесты, сборка, интеграционные тесты на PostgreSQL 16 |

Маршруты приложения работают **только в Node.js-рантайме** (`export const runtime = "nodejs"`);
Edge Runtime и middleware в проекте нет.

## Что уже работает

- Вход через Telegram Mini App: проверка подписи `initData`, возраст данных 300 с,
  создание игрока и сессии, выход (`/api/auth/logout`).
- Коллекция, колоды и открытие наборов: результат считает сервер, клиент только
  отображает.
- Бои PvE и PvP на движке v3: сервер ведёт партию, клиент присылает только
  намерение; состояние восстанавливается из журнала, награда — только опыт
  (`docs/battle-api.md`).
- Ограничение частоты запросов: по IP (если настроен доверенный заголовок) и по
  Telegram ID.
- Health check: `GET /api/db-check` (публично отдаёт только `ok` и время проверки,
  подробности — по токену `DB_CHECK_TOKEN`).
- Проверка production-конфигурации при старте (`instrumentation.ts` →
  `lib/config/startup.ts`) и предупреждение о ненастроенном прокси.
- Резервное копирование и восстановление базы: `scripts/db/backup.sh`,
  `restore.sh`, `verify-backup.sh`.

## Требования

- **Node.js 22.12+** (или 24+) и npm.
- **PostgreSQL** для локального запуска: минимум 13, целевая версия — 16.
- Telegram-бот из @BotFather (нужен только для реального входа в Telegram;
  локально интерфейс открывается и без него).

## Быстрый старт (локально)

```bash
npm ci
cp .env.example .env.local     # Next.js читает .env.local: APP_ORIGIN, TELEGRAM_BOT_TOKEN, PG*
```

Схему разворачивает отдельная команда. Она читает переменные процесса (не
`.env.local`), работает **только с пустой базой** и **не требует суперпользователя**:
достаточно владельца базы (если роли приложения ещё нет — с правом `CREATEROLE`).

```bash
export PGHOST=127.0.0.1 PGPORT=5432 PGDATABASE=chelenpipensk PGUSER=postgres PGPASSWORD=<пароль>
createdb -T template0 chelenpipensk
export CONFIRM_DB_DEPLOY=1
npm run db:deploy              # роль приложения → миграции → права → сверка каталога

# пароль роли приложения хранится вне репозитория
psql -d chelenpipensk -c "ALTER ROLE chelenpipensk_app WITH PASSWORD '<длинный пароль>';"
```

После этого в `.env.local` укажите рабочую роль приложения и запустите dev-сервер:

```
PGUSER=chelenpipensk_app
PGPASSWORD=<пароль роли>
```

```bash
npm run dev                    # http://localhost:3000
```

Приложению нужна именно роль `chelenpipensk_app` — без DDL, `CREATEDB`,
`CREATEROLE` и `BYPASSRLS`. Подробности и сценарий для уже существующей базы —
`docs/database-deployment.md`.

### Если база уже развёрнута

```bash
export PGHOST=… PGPORT=5432 PGDATABASE=… PGUSER=<владелец базы> PGPASSWORD=…
export CONFIRM_DB_GRANTS=1
npm run db:apply-grants        # только роль и права, без миграций и DDL
```

## Переменные окружения

Полный список с пояснениями — в `.env.example`. Обязательны в production:

| Переменная | Назначение |
|---|---|
| `APP_ORIGIN` | Публичный HTTPS-адрес игры; единственный доверенный Origin для POST/DELETE |
| `TELEGRAM_BOT_TOKEN` | Токен бота: проверка подписи `initData` и ключ HMAC для лимитов (≥ 40 символов) |
| `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` | Подключение к PostgreSQL; в облаке `PGHOST` — адрес пулера (`…-pooler…`) |
| `PGSSLMODE` | `require` для Neon (TLS включает драйвер `pg`, код менять не нужно) |

Необязательные:

| Переменная | Назначение |
|---|---|
| `TRUSTED_PROXY_IP_HEADER` | `x-real-ip` или `x-forwarded-for`; без неё лимит по IP выключен (остаётся лимит по Telegram ID) |
| `DB_CHECK_TOKEN` | Токен (≥ 32 символов) для подробной диагностики `/api/db-check` |
| `STRICT_ENV_CHECK` | `1` — останавливать запуск при неполной production-конфигурации |
| `ALLOWED_DEV_ORIGINS` | Дополнительные доверенные Origins только для локальной разработки |

Значения секретов в репозиторий не попадают: `.env`, `.env.local` и любые
`.env.*` кроме `.env.example` перечислены в `.gitignore`. Префикс
`NEXT_PUBLIC_` для токенов не используется никогда.

## npm-скрипты

| Скрипт | Что делает |
|---|---|
| `npm run dev` / `npm run build` / `npm start` | разработка, сборка, запуск собранного приложения |
| `npm test` | unit-тесты (Vitest) |
| `npm run test:integration` | интеграционные тесты против временной локальной базы `chelenpipensk_test` |
| `npm run lint` / `npm run typecheck` | ESLint и `tsc --noEmit` |
| `npm run db:deploy` | развёртывание схемы с нуля (пустая база; суперпользователь не нужен) |
| `npm run db:apply-grants` | только роль и права в существующей базе |
| `npm run db:backup` / `db:verify-backup` / `db:restore` | копия базы, проверка копии, восстановление |
| `npm run host:check` | проверка уже опубликованного адреса (HTTPS, `/`, `/api/db-check`, Origin-политика) |

## База данных

- Актуальная схема — **только** файлы `supabase/migrations/*.sql`, применяемые по
  возрастанию имени. Миграции **не идемпотентны**: каждая применяется ровно один
  раз, изменения схемы вносятся новым файлом.
- Права роли приложения выдаёт `scripts/db/grants.sql` — минимальный набор под
  фактические запросы кода.
- Каталог версии 1.5 регистрируется в `catalog_releases` вместе с SHA-256 файла
  `lib/catalog.json`; при развёртывании хеш сверяется.

> ⚠️ **`supabase/schema.sql` — устаревшая схема; не запускайте её ни до, ни после
> миграций.** Она осталась от первой версии проекта на Supabase, набор таблиц и
> колонок в ней другой (`cards`, `abilities`, `characters`, `game_events`,
> кошелёк с `tokens`, колонка `players.role`):
>
> - **до миграций** — займёт имена таблиц, и миграции упадут на
>   `relation "players" already exists`;
> - **после миграций** — выполнится без ошибки (в файле всюду `create … if not
>   exists`) и добавит лишние устаревшие таблицы и индексы: станет 16 таблиц
>   вместо 13, и проверка схемы из `docs/deployment.md` перестанет сходиться.
>
> В каталоге `supabase/` актуальны только файлы `supabase/migrations/`;
> `schema.sql` лежит рядом как исторический артефакт и не используется ни
> приложением, ни скриптами развёртывания, ни тестами.

### Neon (production)

В управляемом PostgreSQL нет суперпользователя, и это больше не мешает
развёртыванию: `npm run db:deploy` выполняется владельцем проекта Neon (у него
есть `CREATEROLE`), роль `chelenpipensk_app` создаётся сразу безопасной, поэтому
`ALTER ROLE … NOSUPERUSER` не нужен. Ручной путь по шагам 2–5 из
`docs/deployment.md` (SQL Editor: роль, три файла миграций, `grants.sql`) остаётся
равнозначной альтернативой.

Для текущего проекта Neon это уже сделано: база `neondb` (PostgreSQL 16,
`eu-central-1`) содержит схему, роль приложения и её права. Поэтому шаги 2–4
пропускаются, повторно применять миграции нельзя, а проверить состояние можно
запросами из шага 5 — таблицы, каталог и права роли (`t, f, f`).

## Развёртывание

Пошаговая инструкция для бесплатного варианта — **`docs/deployment.md`**
(Vercel Hobby + Neon Free): создание проекта Neon, роль приложения, миграции,
права, переменные окружения Vercel, проверка адреса и подключение к Telegram.

Коротко о том, что важно не перепутать:

1. `APP_ORIGIN` — тот же адрес, что у Vercel: схема, хост и порт должны совпадать
   (только `https://`, без пути и параметров), иначе все POST-запросы получат 403.
2. `PGHOST` — адрес **пулера** Neon (`…-pooler…`), плюс `PGSSLMODE=require`.
3. `TRUSTED_PROXY_IP_HEADER=x-real-ip` включает лимит по IP: Vercel сам
   устанавливает `x-real-ip` и не пропускает подделанные значения.
4. Preview-деплои ветки собираются, но вход в них не работает: доверенный Origin
   один, а у preview свой домен (см. раздел про Preview в `docs/deployment.md`).

## Безопасность

- `initData` проверяется на сервере по алгоритму Telegram (HMAC-SHA256),
  возраст — не больше 300 секунд; подпись сравнивается в постоянном времени.
- Cookie сессии: `__Host-nashi_ludi_session`, `HttpOnly`, `Secure`, `SameSite=Lax`,
  срок 30 дней; токен хранится в базе только как SHA-256-хеш.
- CSRF: в production доверенный Origin один — `APP_ORIGIN`, и только по HTTPS.
- Клиент не начисляет валюту, карты и награды: все результаты считает сервер.
- В логах и сообщениях об ошибках нет значений переменных, строк подключения и
  токенов.
- Подробнее — `docs/security.md`.

## Структура проекта

```
app/                    маршруты API и интерфейс (Next.js App Router)
lib/                    серверная логика: авторизация, игра, БД, конфигурация
lib/battle/             движок боёв v3, серверное состояние и API-служба
lib/catalog.json        каталог v1.5 (карты, персонажи, редкости)
supabase/migrations/    актуальные миграции схемы
scripts/db/             развёртывание, права, резервные копии
scripts/host/           проверка опубликованного адреса
tests/                  unit- и интеграционные тесты
docs/                   развёртывание, база данных, бэкапы, безопасность, CI
```

## Документация

| Документ | О чём |
|---|---|
| `docs/deployment.md` | бесплатное развёртывание: Vercel Hobby + Neon Free, Preview, Telegram |
| `docs/database-deployment.md` | схема, миграции, модель привилегий `chelenpipensk_app` |
| `docs/database-backup.md` | резервные копии, проверка восстановления, расписание |
| `docs/security.md` | авторизация Telegram, сессии, CSRF, лимиты, работа с секретами |
| `docs/battle-api.md` | серверная логика и API боёв, защита от повторов, сроки и награды |
| `docs/ci.md` | GitHub Actions, обязательные проверки ветки `main` |

## Статус

Версия `0.1.0`. Приложение готово к локальной игре и к развёртыванию по
инструкции из `docs/deployment.md`.

- **Neon подключён:** база `neondb` (PostgreSQL 16, регион `eu-central-1`),
  роль приложения `chelenpipensk_app`, миграции применены, права выданы.
- **Vercel ещё не подключён:** аккаунт не регистрировался, публичного деплоя
  нет — это следующий шаг владельца (шаги 6–9 в `docs/deployment.md`).
