BEGIN;

-- PostgreSQL 13+ provides gen_random_uuid() as a core function; no extension required.

CREATE TABLE public.players (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    telegram_id bigint NOT NULL UNIQUE,
    username text,
    display_name text NOT NULL CHECK (length(btrim(display_name)) > 0),
    avatar_url text,
    xp integer NOT NULL DEFAULT 0 CHECK (xp >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.player_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id uuid NOT NULL,
    token_hash bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) > 0),
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    revoked_at timestamptz,
    CONSTRAINT player_sessions_expiry_check CHECK (expires_at > created_at),
    CONSTRAINT player_sessions_revocation_check CHECK (revoked_at IS NULL OR revoked_at >= created_at),
    CONSTRAINT player_sessions_player_fk FOREIGN KEY (player_id)
        REFERENCES public.players (id) ON DELETE RESTRICT
);

CREATE INDEX player_sessions_player_expiry_idx
    ON public.player_sessions (player_id, expires_at);

CREATE TABLE public.catalog_releases (
    version text PRIMARY KEY CHECK (length(btrim(version)) > 0),
    source text NOT NULL CHECK (length(btrim(source)) > 0),
    content_hash text CHECK (content_hash IS NULL OR content_hash ~ '^[0-9a-f]{64}$'),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.player_collection (
    player_id uuid NOT NULL,
    catalog_version text NOT NULL,
    card_id text NOT NULL CHECK (length(btrim(card_id)) > 0),
    quantity integer NOT NULL CHECK (quantity > 0),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT player_collection_pk PRIMARY KEY (player_id, catalog_version, card_id),
    CONSTRAINT player_collection_player_fk FOREIGN KEY (player_id)
        REFERENCES public.players (id) ON DELETE RESTRICT,
    CONSTRAINT player_collection_catalog_fk FOREIGN KEY (catalog_version)
        REFERENCES public.catalog_releases (version) ON DELETE RESTRICT
);

CREATE TABLE public.player_decks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id uuid NOT NULL UNIQUE,
    catalog_version text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT player_decks_player_fk FOREIGN KEY (player_id)
        REFERENCES public.players (id) ON DELETE RESTRICT,
    CONSTRAINT player_decks_catalog_fk FOREIGN KEY (catalog_version)
        REFERENCES public.catalog_releases (version) ON DELETE RESTRICT
);

CREATE TABLE public.player_deck_cards (
    deck_id uuid NOT NULL,
    card_id text NOT NULL CHECK (length(btrim(card_id)) > 0),
    position integer NOT NULL CHECK (position > 0),
    added_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT player_deck_cards_pk PRIMARY KEY (deck_id, card_id),
    CONSTRAINT player_deck_cards_position_uq UNIQUE (deck_id, position),
    CONSTRAINT player_deck_cards_deck_fk FOREIGN KEY (deck_id)
        REFERENCES public.player_decks (id) ON DELETE RESTRICT
);

CREATE TABLE public.player_wallets (
    player_id uuid PRIMARY KEY,
    pack_count integer NOT NULL DEFAULT 0 CHECK (pack_count >= 0),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT player_wallets_player_fk FOREIGN KEY (player_id)
        REFERENCES public.players (id) ON DELETE RESTRICT
);

CREATE TABLE public.pack_transactions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id uuid NOT NULL,
    request_id uuid NOT NULL,
    kind text NOT NULL,
    amount integer NOT NULL,
    CONSTRAINT pack_transactions_kind_check CHECK (kind IN ('grant', 'open', 'battle_reward', 'admin_adjustment')),
    CONSTRAINT pack_transactions_amount_by_kind_check CHECK (
        (kind IN ('grant', 'battle_reward') AND amount > 0)
        OR (kind = 'open' AND amount < 0)
        OR (kind = 'admin_adjustment' AND amount <> 0)
    ),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT pack_transactions_request_uq UNIQUE (player_id, request_id),
    CONSTRAINT pack_transactions_player_fk FOREIGN KEY (player_id)
        REFERENCES public.players (id) ON DELETE RESTRICT
);

CREATE INDEX pack_transactions_player_created_idx
    ON public.pack_transactions (player_id, created_at DESC);

CREATE TABLE public.pack_openings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id uuid NOT NULL,
    request_id uuid NOT NULL,
    catalog_version text NOT NULL,
    card_id text NOT NULL CHECK (length(btrim(card_id)) > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT pack_openings_request_uq UNIQUE (player_id, request_id),
    CONSTRAINT pack_openings_player_fk FOREIGN KEY (player_id)
        REFERENCES public.players (id) ON DELETE RESTRICT,
    CONSTRAINT pack_openings_catalog_fk FOREIGN KEY (catalog_version)
        REFERENCES public.catalog_releases (version) ON DELETE RESTRICT
);

CREATE INDEX pack_openings_player_created_idx
    ON public.pack_openings (player_id, created_at DESC);

-- Register metadata only. Card definitions remain in lib/catalog.json.
-- Fail rather than silently accepting a different catalog under version 1.5.
DO $catalog_registration$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.catalog_releases
        WHERE version = '1.5'
          AND (
              source IS DISTINCT FROM 'lib/catalog.json'
              OR content_hash IS DISTINCT FROM '2f527f452061c19f603810bb43bece087780c1c4028237a20fcbec9be41c12d7'
          )
    ) THEN
        RAISE EXCEPTION 'Catalog version 1.5 is already registered with different metadata';
    END IF;

    INSERT INTO public.catalog_releases (version, source, content_hash)
    VALUES (
        '1.5',
        'lib/catalog.json',
        '2f527f452061c19f603810bb43bece087780c1c4028237a20fcbec9be41c12d7'
    )
    ON CONFLICT (version) DO NOTHING;
END;
$catalog_registration$;

COMMIT;
