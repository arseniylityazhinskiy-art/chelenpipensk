BEGIN;
SET LOCAL lock_timeout = '10s';
LOCK TABLE public.catalog_releases, public.battle_sessions, public.player_collection,
           public.player_decks, public.player_deck_cards IN SHARE ROW EXCLUSIVE MODE;

DO $transition$
BEGIN
    IF NOT EXISTS (
        SELECT FROM public.catalog_releases
        WHERE version = '1.5' AND source = 'lib/catalog.json'
          AND content_hash = '2f527f452061c19f603810bb43bece087780c1c4028237a20fcbec9be41c12d7'
    ) OR NOT EXISTS (
        SELECT FROM public.catalog_releases
        WHERE version = '1.6' AND source = 'lib/catalog.json'
          AND content_hash = '27b5d3e396d08d6767be7f58901d608fc9db8ff33b217930014c9d33148ed8c7'
    ) THEN
        RAISE EXCEPTION 'Unexpected catalog metadata';
    END IF;

    IF EXISTS (
        SELECT FROM public.battle_sessions
        WHERE status IN ('waiting', 'active') AND catalog_version <> '1.6'
    ) THEN
        RAISE EXCEPTION 'Unfinished legacy battle';
    END IF;

    -- Even disjoint cards could silently combine two inventories for one player.
    IF EXISTS (
        SELECT FROM (
            SELECT player_id, catalog_version FROM public.player_collection
            UNION ALL
            SELECT player_id, catalog_version FROM public.player_decks
        ) AS inventory
        GROUP BY player_id
        HAVING count(DISTINCT catalog_version) > 1
            OR bool_or(catalog_version NOT IN ('1.5', '1.6'))
    ) THEN
        RAISE EXCEPTION 'Mixed or unsupported player catalogs';
    END IF;

    -- Both pinned catalogs use exactly C001 through C080.
    IF EXISTS (
        SELECT FROM public.player_collection
        WHERE card_id !~ '^C(00[1-9]|0[1-7][0-9]|080)$'
    ) OR EXISTS (
        SELECT FROM public.player_deck_cards dc
        LEFT JOIN public.player_decks d ON d.id = dc.deck_id
        LEFT JOIN public.player_collection c
          ON c.player_id = d.player_id AND c.catalog_version = d.catalog_version
         AND c.card_id = dc.card_id
        WHERE c.player_id IS NULL
    ) THEN
        RAISE EXCEPTION 'Unknown or unowned card';
    END IF;
END
$transition$;

UPDATE public.player_collection SET catalog_version = '1.6' WHERE catalog_version = '1.5';
UPDATE public.player_decks SET catalog_version = '1.6' WHERE catalog_version = '1.5';
COMMIT;
