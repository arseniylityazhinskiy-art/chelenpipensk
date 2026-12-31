BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE public.card_crafts (
    player_id uuid NOT NULL,
    request_id uuid NOT NULL,
    catalog_version text NOT NULL,
    source_id text NOT NULL,
    reward_id text NOT NULL,
    spent integer NOT NULL,
    received integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (player_id, request_id),
    CONSTRAINT card_crafts_player_fk FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE RESTRICT,
    CONSTRAINT card_crafts_catalog_fk FOREIGN KEY (catalog_version) REFERENCES public.catalog_releases(version) ON DELETE RESTRICT,
    CONSTRAINT card_crafts_trade_check CHECK (
        spent = 3 AND received = 1 AND source_id <> reward_id
        AND source_id ~ '^C[0-9]{3}$' AND reward_id ~ '^C[0-9]{3}$'
    )
);
REVOKE ALL ON public.card_crafts FROM PUBLIC;
-- Fresh installations create this role before running migrations.
-- For a separately named runtime role, grant these same two privileges before rollout.
DO $grants$
BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'chelenpipensk_app') THEN
        GRANT SELECT, INSERT ON public.card_crafts TO chelenpipensk_app;
    END IF;
END
$grants$;
-- An existing row now also records permanent discovery. Never delete a spent card.
ALTER TABLE public.player_collection
    DROP CONSTRAINT player_collection_quantity_check,
    ADD CONSTRAINT player_collection_quantity_check CHECK (quantity >= 0) NOT VALID;
COMMIT;

-- Validate after releasing the exclusive schema lock.
ALTER TABLE public.player_collection VALIDATE CONSTRAINT player_collection_quantity_check;
