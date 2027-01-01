-- Existing inventory and sessions (including waiting challenges) are grandfathered.
ALTER TABLE public.player_collection
  ADD COLUMN IF NOT EXISTS rest_remaining smallint NOT NULL DEFAULT 0
  CHECK (rest_remaining BETWEEN 0 AND 2);
ALTER TABLE public.battle_sessions
  ADD COLUMN IF NOT EXISTS uses_card_rest boolean NOT NULL DEFAULT false;

-- Legacy sessions (including pending PvP) always retain the original combat rules.
ALTER TABLE public.battle_sessions
  ADD COLUMN IF NOT EXISTS rules_version smallint NOT NULL DEFAULT 1
  CHECK (rules_version IN (1, 2));
