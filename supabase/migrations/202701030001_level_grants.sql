-- Existing grants and openings keep both columns NULL.
ALTER TABLE public.pack_transactions
  ADD COLUMN IF NOT EXISTS xp_level integer,
  ADD COLUMN IF NOT EXISTS level_session uuid;

CREATE UNIQUE INDEX IF NOT EXISTS pack_transactions_level_uq
  ON public.pack_transactions (player_id, xp_level) WHERE xp_level IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint
    WHERE conrelid='public.pack_transactions'::regclass AND conname='pack_transactions_level_check') THEN
    ALTER TABLE public.pack_transactions ADD CONSTRAINT pack_transactions_level_check CHECK (
      (xp_level IS NULL AND level_session IS NULL) OR
      (xp_level IS NOT NULL AND xp_level >= 2 AND kind='grant'
        AND amount = CASE WHEN xp_level % 5 = 0 THEN 3 ELSE 1 END)
    );
  END IF;
END $$;
