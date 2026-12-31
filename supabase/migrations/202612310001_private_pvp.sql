-- Existing challenges and clients stay in the public queue.
ALTER TABLE public.battle_sessions ADD COLUMN is_private boolean NOT NULL DEFAULT false;
