-- Права роли приложения на объекты схемы public.
--
-- Набор прав выведен из фактических запросов приложения:
--   players             — upsert при входе (SELECT/INSERT/UPDATE)
--   player_sessions     — создание, чтение, отзыв (SELECT/INSERT/UPDATE)
--   player_collection   — чтение и начисление карт (SELECT/INSERT/UPDATE)
--   player_decks        — создание и обновление колоды (SELECT/INSERT/UPDATE)
--   player_deck_cards   — состав колоды, удаление карты (SELECT/INSERT/DELETE)
--   player_wallets      — остаток наборов (SELECT/INSERT/UPDATE)
--   pack_openings       — история открытий, только добавление (SELECT/INSERT)
--   pack_transactions   — журнал операций, только добавление (SELECT/INSERT)
--   catalog_releases    — проверка здоровья (/api/db-check), только чтение
--   auth_rate_limits    — счётчики попыток входа (SELECT/INSERT/UPDATE/DELETE)
--   battle_sessions     — партии PvE/PvP: состояние и состав (SELECT/INSERT/UPDATE)
--   battle_actions      — журнал решений боя, только добавление (SELECT/INSERT)
--   battle_rewards      — награды за бой (только опыт), только добавление (SELECT/INSERT)
--
-- Скрипт идемпотентен и запускается ПОСЛЕ применения миграций.

REVOKE ALL ON SCHEMA public FROM chelenpipensk_app;
GRANT USAGE ON SCHEMA public TO chelenpipensk_app;

GRANT SELECT, INSERT, UPDATE ON TABLE public.players TO chelenpipensk_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.player_sessions TO chelenpipensk_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.player_collection TO chelenpipensk_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.player_decks TO chelenpipensk_app;
GRANT SELECT, INSERT, DELETE ON TABLE public.player_deck_cards TO chelenpipensk_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.player_wallets TO chelenpipensk_app;
GRANT SELECT, INSERT ON TABLE public.pack_openings TO chelenpipensk_app;
GRANT SELECT, INSERT ON TABLE public.pack_transactions TO chelenpipensk_app;
GRANT SELECT ON TABLE public.catalog_releases TO chelenpipensk_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.auth_rate_limits TO chelenpipensk_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.battle_sessions TO chelenpipensk_app;
GRANT SELECT, INSERT ON TABLE public.battle_actions TO chelenpipensk_app;
GRANT SELECT, INSERT ON TABLE public.battle_rewards TO chelenpipensk_app;
