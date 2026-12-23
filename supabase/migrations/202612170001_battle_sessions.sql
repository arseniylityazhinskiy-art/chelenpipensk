BEGIN;

-- Бои «ЧленПипенск»: состояние партий, журнал решений и награды.
--
-- Схема обслуживает два режима без изменения боевого движка (lib/battle):
--   pve — игрок (сторона A) против серверного ИИ; состав ИИ известен сразу;
--   pvp — два живых игрока: первый создаёт партию в статусе waiting,
--         второй присоединяется, после чего партия становится active.
--
-- Движок детерминирован: состояние боя восстанавливается из seed + журнала
-- решений (battle_actions). Поэтому в базе не хранится «живой» объект боя,
-- а seed никогда не покидает сервер — он не входит ни в один ответ API.
--
-- Экономика не затрагивается: единственная награда — опыт (battle_rewards).
-- Наборы и карты за бои не выдаются.

CREATE TABLE public.battle_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    mode text NOT NULL,
    status text NOT NULL,
    catalog_version text NOT NULL,
    player_a uuid NOT NULL,
    player_b uuid,
    team_a jsonb NOT NULL,
    team_b jsonb,
    seed text NOT NULL,
    turn_no integer NOT NULL DEFAULT 0,
    outcome text,
    result jsonb,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,

    CONSTRAINT battle_sessions_mode_check CHECK (mode IN ('pve', 'pvp')),
    CONSTRAINT battle_sessions_status_check CHECK (status IN ('waiting', 'active', 'finished', 'abandoned', 'expired')),
    -- 32 случайных байта в hex: seed генерируется сервером и клиенту не выдаётся.
    CONSTRAINT battle_sessions_seed_check CHECK (seed ~ '^[0-9a-f]{64}$'),
    CONSTRAINT battle_sessions_turn_check CHECK (turn_no >= 0),
    -- Состав — ровно три карты каталога (правило команды v3), каждая с cardId.
    CONSTRAINT battle_sessions_team_a_shape_check CHECK (
        CASE WHEN jsonb_typeof(team_a) = 'array' THEN jsonb_array_length(team_a) = 3 ELSE false END
        AND NOT team_a @? '$[*] ? (!(@.cardId.type() == "string"))'
    ),
    CONSTRAINT battle_sessions_team_b_shape_check CHECK (
        team_b IS NULL
        OR (
            CASE WHEN jsonb_typeof(team_b) = 'array' THEN jsonb_array_length(team_b) = 3 ELSE false END
            AND NOT team_b @? '$[*] ? (!(@.cardId.type() == "string"))'
        )
    ),
    -- PvE: соперник — ИИ, второго игрока нет. PvP: стороны не могут совпадать.
    CONSTRAINT battle_sessions_players_check CHECK (
        (mode = 'pve' AND player_b IS NULL)
        OR (mode = 'pvp' AND player_b IS DISTINCT FROM player_a)
    ),
    -- PvE: состав ИИ обязателен. PvP: состав стороны B появляется вместе с игроком B.
    CONSTRAINT battle_sessions_teams_mode_check CHECK (
        (mode = 'pve' AND team_b IS NOT NULL)
        OR (mode = 'pvp' AND (player_b IS NULL) = (team_b IS NULL))
    ),
    -- Ожидание второго игрока возможно только в PvP и только без стороны B.
    CONSTRAINT battle_sessions_waiting_check CHECK (
        status <> 'waiting' OR (mode = 'pvp' AND player_b IS NULL)
    ),
    -- Активная PvP-партия всегда с двумя игроками и двумя составами.
    CONSTRAINT battle_sessions_pvp_ready_check CHECK (
        mode = 'pve' OR status <> 'active' OR (player_b IS NOT NULL AND team_b IS NOT NULL)
    ),
    -- Итог фиксируется только вместе со статусом finished.
    CONSTRAINT battle_sessions_outcome_check CHECK (
        (status = 'finished') = (outcome IS NOT NULL)
    ),
    CONSTRAINT battle_sessions_outcome_value_check CHECK (outcome IS NULL OR outcome IN ('win_a', 'win_b', 'draw')),
    CONSTRAINT battle_sessions_result_check CHECK (
        result IS NULL OR (status = 'finished' AND jsonb_typeof(result) = 'object')
    ),
    -- Дата завершения есть только у терминальных статусов.
    CONSTRAINT battle_sessions_finished_at_check CHECK (
        (status IN ('finished', 'abandoned', 'expired')) = (finished_at IS NOT NULL)
    ),
    CONSTRAINT battle_sessions_expiry_check CHECK (expires_at > created_at),
    CONSTRAINT battle_sessions_updated_at_check CHECK (updated_at >= created_at),

    CONSTRAINT battle_sessions_catalog_fk FOREIGN KEY (catalog_version)
        REFERENCES public.catalog_releases (version) ON DELETE RESTRICT,
    CONSTRAINT battle_sessions_player_a_fk FOREIGN KEY (player_a)
        REFERENCES public.players (id) ON DELETE RESTRICT,
    CONSTRAINT battle_sessions_player_b_fk FOREIGN KEY (player_b)
        REFERENCES public.players (id) ON DELETE RESTRICT
);

-- У игрока не может быть двух незавершённых боёв: и как создатель, и как участник.
CREATE UNIQUE INDEX battle_sessions_player_a_active_uq
    ON public.battle_sessions (player_a)
    WHERE status IN ('waiting', 'active');
CREATE UNIQUE INDEX battle_sessions_player_b_active_uq
    ON public.battle_sessions (player_b)
    WHERE status IN ('waiting', 'active');

-- История боёв игрока для профиля: обе стороны.
CREATE INDEX battle_sessions_player_a_created_idx
    ON public.battle_sessions (player_a, created_at DESC);
CREATE INDEX battle_sessions_player_b_created_idx
    ON public.battle_sessions (player_b, created_at DESC);

-- Уборка незавершённых боёв по сроку жизни.
CREATE INDEX battle_sessions_expiry_idx
    ON public.battle_sessions (expires_at)
    WHERE status IN ('waiting', 'active');

-- Очередь ожидания PvP-соперника.
CREATE INDEX battle_sessions_waiting_pvp_idx
    ON public.battle_sessions (created_at)
    WHERE mode = 'pvp' AND status = 'waiting';

CREATE TABLE public.battle_actions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id uuid NOT NULL,
    turn_no integer NOT NULL,
    side smallint NOT NULL,
    request_id uuid NOT NULL,
    decision jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT battle_actions_turn_check CHECK (turn_no > 0),
    CONSTRAINT battle_actions_side_check CHECK (side IN (0, 1)),
    CONSTRAINT battle_actions_decision_check CHECK (jsonb_typeof(decision) = 'object'),
    -- Один ход — одно решение; повторный запрос того же хода отклоняется.
    CONSTRAINT battle_actions_session_turn_uq UNIQUE (session_id, turn_no),
    -- Повторная отправка запроса с тем же requestId не создаёт вторую запись.
    CONSTRAINT battle_actions_session_request_uq UNIQUE (session_id, request_id),

    CONSTRAINT battle_actions_session_fk FOREIGN KEY (session_id)
        REFERENCES public.battle_sessions (id) ON DELETE RESTRICT
);

CREATE TABLE public.battle_rewards (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id uuid NOT NULL,
    player_id uuid NOT NULL,
    request_id uuid NOT NULL,
    reward_kind text NOT NULL,
    amount integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),

    -- На этом этапе единственная награда — опыт. Наборы и карты не выдаются.
    CONSTRAINT battle_rewards_kind_check CHECK (reward_kind IN ('xp')),
    CONSTRAINT battle_rewards_amount_check CHECK (amount > 0),
    -- Одна награда каждого вида на игрока в бою: двойное начисление невозможно.
    CONSTRAINT battle_rewards_session_player_uq UNIQUE (session_id, player_id, reward_kind),
    -- Идемпотентность повторов запроса на награду.
    CONSTRAINT battle_rewards_request_uq UNIQUE (player_id, request_id),

    CONSTRAINT battle_rewards_session_fk FOREIGN KEY (session_id)
        REFERENCES public.battle_sessions (id) ON DELETE RESTRICT,
    CONSTRAINT battle_rewards_player_fk FOREIGN KEY (player_id)
        REFERENCES public.players (id) ON DELETE RESTRICT
);

CREATE INDEX battle_rewards_player_created_idx
    ON public.battle_rewards (player_id, created_at DESC);

-- Таблицы доступны только серверу через роль приложения; клиент к базе не ходит.
ALTER TABLE public.battle_sessions DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.battle_actions DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.battle_rewards DISABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.battle_sessions FROM PUBLIC;
REVOKE ALL ON TABLE public.battle_actions FROM PUBLIC;
REVOKE ALL ON TABLE public.battle_rewards FROM PUBLIC;

GRANT USAGE ON SCHEMA public TO chelenpipensk_app;
-- Боем управляет сервер: чтение, создание и обновление партии.
GRANT SELECT, INSERT, UPDATE ON TABLE public.battle_sessions TO chelenpipensk_app;
-- Журнал решений и награды — только добавление, без правки и удаления.
GRANT SELECT, INSERT ON TABLE public.battle_actions TO chelenpipensk_app;
GRANT SELECT, INSERT ON TABLE public.battle_rewards TO chelenpipensk_app;

COMMIT;
