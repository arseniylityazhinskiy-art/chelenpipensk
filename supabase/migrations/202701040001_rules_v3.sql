-- Preserve the legacy default and every stored version. A single atomic DDL statement.
ALTER TABLE public.battle_sessions
  DROP CONSTRAINT IF EXISTS battle_sessions_rules_version_check,
  ADD CONSTRAINT battle_sessions_rules_version_check CHECK (rules_version IN (1, 2, 3));
