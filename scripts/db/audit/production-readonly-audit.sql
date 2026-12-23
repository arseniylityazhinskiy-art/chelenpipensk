-- ============================================================================
-- ЧленПипенск · READ-ONLY аудит production (Neon, PostgreSQL 16)
-- ============================================================================
--
-- Назначение: безопасная инвентаризация production-базы перед созданием
-- резервной копии и очисткой пользовательских данных (задача 37, v1.1).
--
-- Гарантии безопасности:
--   * транзакция открывается как READ ONLY — любая попытка записи упадёт;
--   * в файле нет INSERT/UPDATE/DELETE/TRUNCATE, CREATE/ALTER/DROP, GRANT/REVOKE,
--     вызовов миграций и серверных функций, меняющих состояние;
--   * нет обращений к внешним сервисам, нет COPY, нет временных таблиц;
--   * вывод содержит только имена объектов и СЧЁТЧИКИ строк — без ПДн игроков,
--     без telegram_id, username, display_name, токенов и содержимого jsonb.
--
-- Совместимость: чистый SQL (psql и Neon SQL Editor), без psql-мета-команд.
-- Если какой-то блок завершается ошибкой «relation does not exist» — это
-- НАХОДКА (таблица отсутствует), а не сбой аудита: выполняйте файл без
-- ON_ERROR_STOP, чтобы получить остальные блоки.
--
-- Как читать результат:
--   * блоки «MISSING / UNEXPECTED» — ПУСТОЙ результат означает «расхождений нет»;
--   * блоки-счётчики сравнивайте с ожидаемыми значениями в шапке блока;
--   * любые строки в блоках MISSING/UNEXPECTED — повод остановиться и
--     согласовать действия с владельцем до backup/очистки.
--
-- Ожидаемая схема v1.1 (три миграции supabase/migrations):
--   13 таблиц, 16 внешних ключей (все ON DELETE RESTRICT),
--   34 индекса, 13 первичных ключей, 10 уникальных ограничений,
--   39 CHECK-ограничений (25 именованных), 80 колонок,
--   каталог 1.5 / lib/catalog.json /
--   2f527f452061c19f603810bb43bece087780c1c4028237a20fcbec9be41c12d7.
-- ============================================================================

BEGIN;
SET TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '120s';
SET LOCAL lock_timeout = '5s';
SET LOCAL idle_in_transaction_session_timeout = '120s';

-- ----------------------------------------------------------------------------
-- [1] Кто и куда подключён: версия, база, роль, адрес сервера, SSL.
--     Версия PostgreSQL обязана быть 16.x, transaction_read_only = on.
-- ----------------------------------------------------------------------------
SELECT 'SECTION 1 / CONNECTION' AS section;

SELECT
    now()                                   AS checked_at_utc,
    version()                               AS server_version,
    current_setting('server_version_num')   AS server_version_num,
    current_database()                      AS database,
    current_user                            AS connected_role,
    session_user                            AS session_role,
    pg_get_userbyid(d.datdba)               AS database_owner,
    inet_server_addr()                      AS server_addr,
    inet_server_port()                      AS server_port,
    current_setting('ssl', true)            AS ssl,
    current_setting('transaction_read_only') AS transaction_read_only,
    pg_is_in_recovery()                     AS in_recovery
FROM pg_database d
WHERE d.datname = current_database();

-- ----------------------------------------------------------------------------
-- [2] Размер, кодировка и collation базы (оценка объёма backup).
-- ----------------------------------------------------------------------------
SELECT 'SECTION 2 / DATABASE' AS section;

SELECT
    datname,
    pg_encoding_to_char(encoding)          AS encoding,
    datcollate,
    datctype,
    pg_size_pretty(pg_database_size(datname)) AS size_pretty,
    pg_database_size(datname)              AS size_bytes
FROM pg_database
WHERE datname = current_database();

-- ----------------------------------------------------------------------------
-- [3] Расширения (ожидается минимум plpgsql; лишние — повод проверить,
--     откуда они взялись).
-- ----------------------------------------------------------------------------
SELECT 'SECTION 3 / EXTENSIONS' AS section;

SELECT extname, extversion
FROM pg_extension
ORDER BY extname;

-- ----------------------------------------------------------------------------
-- [4] Роли приложения. Пароли не выбираются.
--     Ожидается chelenpipensk_app: rolsuper = false, rolbypassrls = false.
-- ----------------------------------------------------------------------------
SELECT 'SECTION 4 / ROLES' AS section;

SELECT rolname, rolsuper, rolcanlogin, rolcreatedb, rolcreaterole, rolbypassrls, rolconnlimit
FROM pg_roles
WHERE rolname LIKE 'chelenpipensk%' OR rolname = current_user
ORDER BY rolname;

-- ----------------------------------------------------------------------------
-- [5] Каталог: ровно одна запись, version = 1.5, source = lib/catalog.json,
--     content_hash = SHA-256 файла lib/catalog.json, все *_matches = true.
--     ВНИМАНИЕ: блок обращается к public.catalog_releases напрямую; если
--     таблицы нет — это критическая находка.
-- ----------------------------------------------------------------------------
SELECT 'SECTION 5 / CATALOG' AS section;

SELECT
    version,
    source,
    content_hash,
    created_at,
    (version = '1.5') AS version_matches,
    (source = 'lib/catalog.json') AS source_matches,
    (content_hash = '2f527f452061c19f603810bb43bece087780c1c4028237a20fcbec9be41c12d7') AS content_hash_matches
FROM public.catalog_releases
ORDER BY created_at, version;

SELECT 'SECTION 5b / CATALOG COUNTERS' AS section;

SELECT
    count(*) AS catalog_rows,
    count(*) FILTER (WHERE version = '1.5') AS rows_for_1_5,
    count(*) FILTER (WHERE content_hash = '2f527f452061c19f603810bb43bece087780c1c4028237a20fcbec9be41c12d7') AS rows_with_approved_hash
FROM public.catalog_releases;

-- ----------------------------------------------------------------------------
-- [6] Ожидаемые 13 таблиц, которых НЕТ в public. Ожидается: пусто.
-- ----------------------------------------------------------------------------
SELECT 'SECTION 6 / MISSING TABLES' AS section;

WITH expected(name) AS (
    VALUES
        ('players'),
        ('player_sessions'),
        ('player_collection'),
        ('player_decks'),
        ('player_deck_cards'),
        ('player_wallets'),
        ('pack_openings'),
        ('pack_transactions'),
        ('battle_sessions'),
        ('battle_actions'),
        ('battle_rewards'),
        ('auth_rate_limits'),
        ('catalog_releases')
), actual AS (
    SELECT table_name AS name
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
)
SELECT e.name AS missing_table
FROM expected e
WHERE NOT EXISTS (SELECT 1 FROM actual a WHERE a.name = e.name)
ORDER BY 1;

-- ----------------------------------------------------------------------------
-- [7] Неожиданные таблицы в public (нет в утверждённых миграциях).
--     Ожидается: пусто. Любая строка — проверить происхождение и внешние ключи.
-- ----------------------------------------------------------------------------
SELECT 'SECTION 7 / UNEXPECTED TABLES' AS section;

WITH expected(name) AS (
    VALUES
        ('players'),
        ('player_sessions'),
        ('player_collection'),
        ('player_decks'),
        ('player_deck_cards'),
        ('player_wallets'),
        ('pack_openings'),
        ('pack_transactions'),
        ('battle_sessions'),
        ('battle_actions'),
        ('battle_rewards'),
        ('auth_rate_limits'),
        ('catalog_releases')
)
SELECT
    c.relname AS unexpected_table,
    (SELECT count(*) FROM information_schema.columns col
      WHERE col.table_schema = 'public' AND col.table_name = c.relname) AS column_count,
    pg_size_pretty(pg_total_relation_size(c.oid)) AS total_size
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p')
  AND c.relname NOT IN (SELECT name FROM expected)
ORDER BY 1;

-- ----------------------------------------------------------------------------
-- [8] Объекты вне public (таблицы/представления/последовательности) в
--     пользовательских схемах. Ожидается: пусто.
-- ----------------------------------------------------------------------------
SELECT 'SECTION 8 / OBJECTS OUTSIDE PUBLIC' AS section;

SELECT n.nspname AS schema_name, c.relname AS object_name, c.relkind AS object_kind
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  AND n.nspname <> 'public'
  AND n.nspname NOT LIKE 'pg_temp%'
  AND n.nspname NOT LIKE 'pg_toast_temp%'
  AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
ORDER BY 1, 2;

-- ----------------------------------------------------------------------------
-- [9] Количество записей и размер по каждой таблице public.
--     Только счётчики, без содержимого и ПДн.
--     Если у роли нет SELECT на таблицу, row_count = NULL (см. can_select).
-- ----------------------------------------------------------------------------
SELECT 'SECTION 9 / ROW COUNTS' AS section;

SELECT
    c.relname AS table_name,
    CASE
        WHEN has_table_privilege(c.oid, 'SELECT') THEN
            (xpath('/row/c/text()',
                   query_to_xml(
                       format('SELECT count(*) AS c FROM %I.%I', n.nspname, c.relname),
                       false, true, ''
                   )))[1]::text::bigint
        ELSE NULL
    END AS row_count,
    pg_total_relation_size(c.oid) AS total_size_bytes,
    pg_size_pretty(pg_total_relation_size(c.oid)) AS total_size,
    has_table_privilege(c.oid, 'SELECT') AS can_select
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p')
ORDER BY 1;

-- ----------------------------------------------------------------------------
-- [10] Полный список колонок 13 таблиц: имя, порядок, тип, NULL/NOT NULL,
--      DEFAULT. Используется для ручной сверки с миграциями.
-- ----------------------------------------------------------------------------
SELECT 'SECTION 10 / COLUMNS' AS section;

SELECT table_name, ordinal_position, column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN (
      'players', 'player_sessions', 'player_collection', 'player_decks',
      'player_deck_cards', 'player_wallets', 'pack_openings', 'pack_transactions',
      'battle_sessions', 'battle_actions', 'battle_rewards', 'auth_rate_limits',
      'catalog_releases'
  )
ORDER BY table_name, ordinal_position;

-- ----------------------------------------------------------------------------
-- [11] Расхождения колонок с ожидаемым списком из трёх миграций (80 колонок).
--      Ожидается: пусто. Иначе finding объясняет, что именно не совпало.
-- ----------------------------------------------------------------------------
SELECT 'SECTION 11 / COLUMN DIFFS' AS section;

WITH expected(table_name, column_name, data_type, is_nullable) AS (
    VALUES
        ('players', 'id', 'uuid', 'NO'),
        ('players', 'telegram_id', 'bigint', 'NO'),
        ('players', 'username', 'text', 'YES'),
        ('players', 'display_name', 'text', 'NO'),
        ('players', 'avatar_url', 'text', 'YES'),
        ('players', 'xp', 'integer', 'NO'),
        ('players', 'created_at', 'timestamp with time zone', 'NO'),
        ('players', 'updated_at', 'timestamp with time zone', 'NO'),

        ('player_sessions', 'id', 'uuid', 'NO'),
        ('player_sessions', 'player_id', 'uuid', 'NO'),
        ('player_sessions', 'token_hash', 'bytea', 'NO'),
        ('player_sessions', 'expires_at', 'timestamp with time zone', 'NO'),
        ('player_sessions', 'created_at', 'timestamp with time zone', 'NO'),
        ('player_sessions', 'revoked_at', 'timestamp with time zone', 'YES'),

        ('catalog_releases', 'version', 'text', 'NO'),
        ('catalog_releases', 'source', 'text', 'NO'),
        ('catalog_releases', 'content_hash', 'text', 'YES'),
        ('catalog_releases', 'created_at', 'timestamp with time zone', 'NO'),

        ('player_collection', 'player_id', 'uuid', 'NO'),
        ('player_collection', 'catalog_version', 'text', 'NO'),
        ('player_collection', 'card_id', 'text', 'NO'),
        ('player_collection', 'quantity', 'integer', 'NO'),
        ('player_collection', 'updated_at', 'timestamp with time zone', 'NO'),

        ('player_decks', 'id', 'uuid', 'NO'),
        ('player_decks', 'player_id', 'uuid', 'NO'),
        ('player_decks', 'catalog_version', 'text', 'NO'),
        ('player_decks', 'updated_at', 'timestamp with time zone', 'NO'),

        ('player_deck_cards', 'deck_id', 'uuid', 'NO'),
        ('player_deck_cards', 'card_id', 'text', 'NO'),
        ('player_deck_cards', 'position', 'integer', 'NO'),
        ('player_deck_cards', 'added_at', 'timestamp with time zone', 'NO'),

        ('player_wallets', 'player_id', 'uuid', 'NO'),
        ('player_wallets', 'pack_count', 'integer', 'NO'),
        ('player_wallets', 'updated_at', 'timestamp with time zone', 'NO'),

        ('pack_transactions', 'id', 'uuid', 'NO'),
        ('pack_transactions', 'player_id', 'uuid', 'NO'),
        ('pack_transactions', 'request_id', 'uuid', 'NO'),
        ('pack_transactions', 'kind', 'text', 'NO'),
        ('pack_transactions', 'amount', 'integer', 'NO'),
        ('pack_transactions', 'created_at', 'timestamp with time zone', 'NO'),

        ('pack_openings', 'id', 'uuid', 'NO'),
        ('pack_openings', 'player_id', 'uuid', 'NO'),
        ('pack_openings', 'request_id', 'uuid', 'NO'),
        ('pack_openings', 'catalog_version', 'text', 'NO'),
        ('pack_openings', 'card_id', 'text', 'NO'),
        ('pack_openings', 'created_at', 'timestamp with time zone', 'NO'),

        ('auth_rate_limits', 'key_hash', 'bytea', 'NO'),
        ('auth_rate_limits', 'window_started_at', 'timestamp with time zone', 'NO'),
        ('auth_rate_limits', 'request_count', 'integer', 'NO'),
        ('auth_rate_limits', 'updated_at', 'timestamp with time zone', 'NO'),

        ('battle_sessions', 'id', 'uuid', 'NO'),
        ('battle_sessions', 'mode', 'text', 'NO'),
        ('battle_sessions', 'status', 'text', 'NO'),
        ('battle_sessions', 'catalog_version', 'text', 'NO'),
        ('battle_sessions', 'player_a', 'uuid', 'NO'),
        ('battle_sessions', 'player_b', 'uuid', 'YES'),
        ('battle_sessions', 'team_a', 'jsonb', 'NO'),
        ('battle_sessions', 'team_b', 'jsonb', 'YES'),
        ('battle_sessions', 'seed', 'text', 'NO'),
        ('battle_sessions', 'turn_no', 'integer', 'NO'),
        ('battle_sessions', 'outcome', 'text', 'YES'),
        ('battle_sessions', 'result', 'jsonb', 'YES'),
        ('battle_sessions', 'expires_at', 'timestamp with time zone', 'NO'),
        ('battle_sessions', 'created_at', 'timestamp with time zone', 'NO'),
        ('battle_sessions', 'updated_at', 'timestamp with time zone', 'NO'),
        ('battle_sessions', 'finished_at', 'timestamp with time zone', 'YES'),

        ('battle_actions', 'id', 'uuid', 'NO'),
        ('battle_actions', 'session_id', 'uuid', 'NO'),
        ('battle_actions', 'turn_no', 'integer', 'NO'),
        ('battle_actions', 'side', 'smallint', 'NO'),
        ('battle_actions', 'request_id', 'uuid', 'NO'),
        ('battle_actions', 'decision', 'jsonb', 'NO'),
        ('battle_actions', 'created_at', 'timestamp with time zone', 'NO'),

        ('battle_rewards', 'id', 'uuid', 'NO'),
        ('battle_rewards', 'session_id', 'uuid', 'NO'),
        ('battle_rewards', 'player_id', 'uuid', 'NO'),
        ('battle_rewards', 'request_id', 'uuid', 'NO'),
        ('battle_rewards', 'reward_kind', 'text', 'NO'),
        ('battle_rewards', 'amount', 'integer', 'NO'),
        ('battle_rewards', 'created_at', 'timestamp with time zone', 'NO')
), actual AS (
    SELECT table_name, column_name, data_type, is_nullable
    FROM information_schema.columns
    WHERE table_schema = 'public'
)
SELECT
    COALESCE(e.table_name, a.table_name)     AS table_name,
    COALESCE(e.column_name, a.column_name)   AS column_name,
    e.data_type                              AS expected_type,
    a.data_type                              AS actual_type,
    e.is_nullable                            AS expected_nullable,
    a.is_nullable                            AS actual_nullable,
    CASE
        WHEN e.column_name IS NULL THEN 'UNEXPECTED COLUMN'
        WHEN a.column_name IS NULL THEN 'MISSING COLUMN'
        WHEN e.data_type <> a.data_type THEN 'DIFFERENT TYPE'
        ELSE 'DIFFERENT NULLABILITY'
    END AS finding
FROM expected e
FULL OUTER JOIN actual a
  ON a.table_name = e.table_name AND a.column_name = e.column_name
WHERE e.column_name IS NULL
   OR a.column_name IS NULL
   OR e.data_type <> a.data_type
   OR e.is_nullable <> a.is_nullable
ORDER BY 1, 2;

-- ----------------------------------------------------------------------------
-- [12] Первичные ключи: 13 ожидаемых имён. Ожидается: пусто.
-- ----------------------------------------------------------------------------
SELECT 'SECTION 12 / PRIMARY KEY DIFFS' AS section;

WITH expected(name) AS (
    VALUES
        ('auth_rate_limits_pkey'),
        ('battle_actions_pkey'),
        ('battle_rewards_pkey'),
        ('battle_sessions_pkey'),
        ('catalog_releases_pkey'),
        ('pack_openings_pkey'),
        ('pack_transactions_pkey'),
        ('player_collection_pk'),
        ('player_deck_cards_pk'),
        ('player_decks_pkey'),
        ('player_sessions_pkey'),
        ('player_wallets_pkey'),
        ('players_pkey')
), actual AS (
    SELECT conname AS name
    FROM pg_constraint
    WHERE contype = 'p' AND connamespace = 'public'::regnamespace
)
SELECT e.name AS primary_key, 'MISSING' AS finding
FROM expected e
WHERE NOT EXISTS (SELECT 1 FROM actual a WHERE a.name = e.name)
UNION ALL
SELECT a.name, 'UNEXPECTED'
FROM actual a
WHERE NOT EXISTS (SELECT 1 FROM expected e WHERE e.name = a.name)
ORDER BY 2 DESC, 1;

-- ----------------------------------------------------------------------------
-- [13] Уникальные ограничения: 10 ожидаемых имён. Ожидается: пусто.
-- ----------------------------------------------------------------------------
SELECT 'SECTION 13 / UNIQUE CONSTRAINT DIFFS' AS section;

WITH expected(name) AS (
    VALUES
        ('battle_actions_session_request_uq'),
        ('battle_actions_session_turn_uq'),
        ('battle_rewards_request_uq'),
        ('battle_rewards_session_player_uq'),
        ('pack_openings_request_uq'),
        ('pack_transactions_request_uq'),
        ('player_deck_cards_position_uq'),
        ('player_decks_player_id_key'),
        ('player_sessions_token_hash_key'),
        ('players_telegram_id_key')
), actual AS (
    SELECT conname AS name
    FROM pg_constraint
    WHERE contype = 'u' AND connamespace = 'public'::regnamespace
)
SELECT e.name AS unique_constraint, 'MISSING' AS finding
FROM expected e
WHERE NOT EXISTS (SELECT 1 FROM actual a WHERE a.name = e.name)
UNION ALL
SELECT a.name, 'UNEXPECTED'
FROM actual a
WHERE NOT EXISTS (SELECT 1 FROM expected e WHERE e.name = a.name)
ORDER BY 2 DESC, 1;

-- ----------------------------------------------------------------------------
-- [14] Все внешние ключи: таблица, определение, правило ON DELETE, валидность.
--      Ожидается: 16 строк, on_delete = RESTRICT, validated = true.
-- ----------------------------------------------------------------------------
SELECT 'SECTION 14 / FOREIGN KEYS' AS section;

SELECT
    con.conname                         AS constraint_name,
    src.relname                         AS table_name,
    pg_get_constraintdef(con.oid)       AS definition,
    con.confdeltype                     AS on_delete_code,
    CASE con.confdeltype
        WHEN 'r' THEN 'RESTRICT'
        WHEN 'c' THEN 'CASCADE'
        WHEN 'n' THEN 'SET NULL'
        WHEN 'd' THEN 'SET DEFAULT'
        ELSE 'NO ACTION'
    END                                 AS on_delete,
    con.confupdtype                     AS on_update_code,
    con.convalidated                    AS validated,
    tgt.relname                         AS referenced_table
FROM pg_constraint con
JOIN pg_class src ON src.oid = con.conrelid
JOIN pg_class tgt ON tgt.oid = con.confrelid
WHERE con.contype = 'f'
  AND con.connamespace = 'public'::regnamespace
ORDER BY 2, 1;

-- ----------------------------------------------------------------------------
-- [15] Нарушения политики внешних ключей: ON DELETE не RESTRICT или
--      ограничение не прошло валидацию. Ожидается: пусто.
-- ----------------------------------------------------------------------------
SELECT 'SECTION 15 / FOREIGN KEY POLICY VIOLATIONS' AS section;

SELECT conname, confdeltype, convalidated
FROM pg_constraint
WHERE contype = 'f'
  AND connamespace = 'public'::regnamespace
  AND (confdeltype <> 'r' OR convalidated = false)
ORDER BY 1;

-- ----------------------------------------------------------------------------
-- [16] Расхождения списка внешних ключей с ожидаемыми 16 именами.
--      Ожидается: пусто.
-- ----------------------------------------------------------------------------
SELECT 'SECTION 16 / FOREIGN KEY DIFFS' AS section;

WITH expected(name) AS (
    VALUES
        ('battle_actions_session_fk'),
        ('battle_rewards_player_fk'),
        ('battle_rewards_session_fk'),
        ('battle_sessions_catalog_fk'),
        ('battle_sessions_player_a_fk'),
        ('battle_sessions_player_b_fk'),
        ('pack_openings_catalog_fk'),
        ('pack_openings_player_fk'),
        ('pack_transactions_player_fk'),
        ('player_collection_catalog_fk'),
        ('player_collection_player_fk'),
        ('player_deck_cards_deck_fk'),
        ('player_decks_catalog_fk'),
        ('player_decks_player_fk'),
        ('player_sessions_player_fk'),
        ('player_wallets_player_fk')
), actual AS (
    SELECT conname AS name
    FROM pg_constraint
    WHERE contype = 'f' AND connamespace = 'public'::regnamespace
)
SELECT e.name AS foreign_key, 'MISSING' AS finding
FROM expected e
WHERE NOT EXISTS (SELECT 1 FROM actual a WHERE a.name = e.name)
UNION ALL
SELECT a.name, 'UNEXPECTED'
FROM actual a
WHERE NOT EXISTS (SELECT 1 FROM expected e WHERE e.name = a.name)
ORDER BY 2 DESC, 1;

-- ----------------------------------------------------------------------------
-- [17] CHECK-ограничения: всего 39, из них 25 именованных ожидаемых.
--      Если check_total <> 39 — схема отличается от утверждённой.
-- ----------------------------------------------------------------------------
SELECT 'SECTION 17 / CHECK COUNTERS' AS section;

SELECT
    count(*) AS check_total,
    count(*) FILTER (WHERE conname IN (
        'battle_actions_decision_check',
        'battle_actions_side_check',
        'battle_actions_turn_check',
        'battle_rewards_amount_check',
        'battle_rewards_kind_check',
        'battle_sessions_expiry_check',
        'battle_sessions_finished_at_check',
        'battle_sessions_mode_check',
        'battle_sessions_outcome_check',
        'battle_sessions_outcome_value_check',
        'battle_sessions_players_check',
        'battle_sessions_pvp_ready_check',
        'battle_sessions_result_check',
        'battle_sessions_seed_check',
        'battle_sessions_status_check',
        'battle_sessions_team_a_shape_check',
        'battle_sessions_team_b_shape_check',
        'battle_sessions_teams_mode_check',
        'battle_sessions_turn_check',
        'battle_sessions_updated_at_check',
        'battle_sessions_waiting_check',
        'pack_transactions_amount_by_kind_check',
        'pack_transactions_kind_check',
        'player_sessions_expiry_check',
        'player_sessions_revocation_check'
    )) AS named_expected_present
FROM pg_constraint
WHERE contype = 'c' AND connamespace = 'public'::regnamespace;

-- ----------------------------------------------------------------------------
-- [18] Полный список CHECK-ограничений с определениями (для ручной сверки).
-- ----------------------------------------------------------------------------
SELECT 'SECTION 18 / CHECK CONSTRAINTS' AS section;

SELECT
    con.conname                     AS constraint_name,
    src.relname                     AS table_name,
    pg_get_constraintdef(con.oid)   AS definition
FROM pg_constraint con
JOIN pg_class src ON src.oid = con.conrelid
WHERE con.contype = 'c'
  AND con.connamespace = 'public'::regnamespace
ORDER BY 2, 1;

-- ----------------------------------------------------------------------------
-- [19] Индексы: расхождение с 34 ожидаемыми именами.
--      Ожидается: пусто.
-- ----------------------------------------------------------------------------
SELECT 'SECTION 19 / INDEX DIFFS' AS section;

WITH expected(name) AS (
    VALUES
        ('auth_rate_limits_pkey'),
        ('battle_actions_pkey'),
        ('battle_rewards_pkey'),
        ('battle_sessions_pkey'),
        ('catalog_releases_pkey'),
        ('pack_openings_pkey'),
        ('pack_transactions_pkey'),
        ('player_collection_pk'),
        ('player_deck_cards_pk'),
        ('player_decks_pkey'),
        ('player_sessions_pkey'),
        ('player_wallets_pkey'),
        ('players_pkey'),
        ('battle_actions_session_request_uq'),
        ('battle_actions_session_turn_uq'),
        ('battle_rewards_request_uq'),
        ('battle_rewards_session_player_uq'),
        ('pack_openings_request_uq'),
        ('pack_transactions_request_uq'),
        ('player_deck_cards_position_uq'),
        ('player_decks_player_id_key'),
        ('player_sessions_token_hash_key'),
        ('players_telegram_id_key'),
        ('auth_rate_limits_window_started_idx'),
        ('battle_rewards_player_created_idx'),
        ('battle_sessions_expiry_idx'),
        ('battle_sessions_player_a_active_uq'),
        ('battle_sessions_player_a_created_idx'),
        ('battle_sessions_player_b_active_uq'),
        ('battle_sessions_player_b_created_idx'),
        ('battle_sessions_waiting_pvp_idx'),
        ('pack_openings_player_created_idx'),
        ('pack_transactions_player_created_idx'),
        ('player_sessions_player_expiry_idx')
), actual AS (
    SELECT idx.relname AS name
    FROM pg_index i
    JOIN pg_class idx ON idx.oid = i.indexrelid
    JOIN pg_class tbl ON tbl.oid = i.indrelid
    WHERE tbl.relnamespace = 'public'::regnamespace
)
SELECT e.name AS index_name, 'MISSING' AS finding
FROM expected e
WHERE NOT EXISTS (SELECT 1 FROM actual a WHERE a.name = e.name)
UNION ALL
SELECT a.name, 'UNEXPECTED'
FROM actual a
WHERE NOT EXISTS (SELECT 1 FROM expected e WHERE e.name = a.name)
ORDER BY 2 DESC, 1;

-- ----------------------------------------------------------------------------
-- [20] Полный список индексов с определениями и признаком валидности.
--      Ожидается 34 строки, indisvalid = true у всех.
-- ----------------------------------------------------------------------------
SELECT 'SECTION 20 / INDEXES' AS section;

SELECT
    idx.relname             AS index_name,
    tbl.relname             AS table_name,
    i.indisunique           AS is_unique,
    i.indisprimary          AS is_primary,
    i.indisvalid            AS is_valid,
    pg_get_indexdef(i.indexrelid) AS definition
FROM pg_index i
JOIN pg_class idx ON idx.oid = i.indexrelid
JOIN pg_class tbl ON tbl.oid = i.indrelid
WHERE tbl.relnamespace = 'public'::regnamespace
ORDER BY 2, 1;

-- ----------------------------------------------------------------------------
-- [21] Справочно: внешние ключи без ведущего индекса на колонке-источнике.
--      Это не ошибка схемы, но полезно для оценки скорости DELETE/CASCADE.
-- ----------------------------------------------------------------------------
SELECT 'SECTION 21 / FOREIGN KEYS WITHOUT LEADING INDEX' AS section;

SELECT
    con.conname                     AS constraint_name,
    src.relname                     AS table_name,
    pg_get_constraintdef(con.oid)   AS definition
FROM pg_constraint con
JOIN pg_class src ON src.oid = con.conrelid
WHERE con.contype = 'f'
  AND con.connamespace = 'public'::regnamespace
  AND NOT EXISTS (
      SELECT 1
      FROM pg_index i
      WHERE i.indrelid = con.conrelid
        AND i.indisvalid
        AND i.indkey[0] = con.conkey[1]
  )
ORDER BY 2, 1;

-- ----------------------------------------------------------------------------
-- [22] Неизвестные зависимости: внешние ключи ИЗ таблиц вне утверждённых 13,
--      которые ссылаются на players и другие пользовательские таблицы.
--      Ожидается: пусто. Любая строка — стоп-сигнал перед очисткой.
-- ----------------------------------------------------------------------------
SELECT 'SECTION 22 / EXTERNAL DEPENDENTS' AS section;

SELECT
    n.nspname                       AS referencing_schema,
    src.relname                     AS referencing_table,
    con.conname                     AS constraint_name,
    tgt.relname                     AS referenced_table,
    pg_get_constraintdef(con.oid)   AS definition
FROM pg_constraint con
JOIN pg_class src ON src.oid = con.conrelid
JOIN pg_namespace n ON n.oid = src.relnamespace
JOIN pg_class tgt ON tgt.oid = con.confrelid
WHERE con.contype = 'f'
  AND tgt.relnamespace = 'public'::regnamespace
  AND tgt.relname IN (
      'players', 'player_sessions', 'player_collection', 'player_decks',
      'player_deck_cards', 'player_wallets', 'pack_openings', 'pack_transactions',
      'battle_sessions', 'battle_actions', 'battle_rewards', 'auth_rate_limits',
      'catalog_releases'
  )
  AND src.relname NOT IN (
      'players', 'player_sessions', 'player_collection', 'player_decks',
      'player_deck_cards', 'player_wallets', 'pack_openings', 'pack_transactions',
      'battle_sessions', 'battle_actions', 'battle_rewards', 'auth_rate_limits',
      'catalog_releases'
  )
ORDER BY 1, 2, 3;

-- ----------------------------------------------------------------------------
-- [23] RLS: ожидается rls_enabled = false, rls_forced = false,
--      policy_count = 0 у всех таблиц public.
-- ----------------------------------------------------------------------------
SELECT 'SECTION 23 / ROW LEVEL SECURITY' AS section;

SELECT
    c.relname           AS table_name,
    c.relrowsecurity    AS rls_enabled,
    c.relforcerowsecurity AS rls_forced,
    (SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid) AS policy_count
FROM pg_class c
WHERE c.relnamespace = 'public'::regnamespace
  AND c.relkind IN ('r', 'p')
ORDER BY 1;

-- ----------------------------------------------------------------------------
-- [24] Триггеры: ожидается пусто (схема не использует триггеры).
-- ----------------------------------------------------------------------------
SELECT 'SECTION 24 / TRIGGERS' AS section;

SELECT
    c.relname                   AS table_name,
    t.tgname                    AS trigger_name,
    t.tgenabled                 AS enabled,
    pg_get_triggerdef(t.oid)    AS definition
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
WHERE NOT t.tgisinternal
  AND c.relnamespace = 'public'::regnamespace
ORDER BY 1, 2;

-- ----------------------------------------------------------------------------
-- [25] Владельцы таблиц (справочно; ожидается роль-владелец базы).
-- ----------------------------------------------------------------------------
SELECT 'SECTION 25 / TABLE OWNERS' AS section;

SELECT c.relname AS table_name, pg_get_userbyid(c.relowner) AS owner
FROM pg_class c
WHERE c.relnamespace = 'public'::regnamespace
  AND c.relkind IN ('r', 'p')
ORDER BY 1;

-- ----------------------------------------------------------------------------
-- [26] Матрица прав роли chelenpipensk_app (справочно).
--      Если роли нет, значения NULL (см. блок 4).
-- ----------------------------------------------------------------------------
SELECT 'SECTION 26 / APP ROLE PRIVILEGES' AS section;

SELECT
    c.relname AS table_name,
    has_table_privilege(to_regrole('chelenpipensk_app'), c.oid, 'SELECT') AS app_select,
    has_table_privilege(to_regrole('chelenpipensk_app'), c.oid, 'INSERT') AS app_insert,
    has_table_privilege(to_regrole('chelenpipensk_app'), c.oid, 'UPDATE') AS app_update,
    has_table_privilege(to_regrole('chelenpipensk_app'), c.oid, 'DELETE') AS app_delete
FROM pg_class c
WHERE c.relnamespace = 'public'::regnamespace
  AND c.relkind IN ('r', 'p')
ORDER BY 1;

COMMIT;
