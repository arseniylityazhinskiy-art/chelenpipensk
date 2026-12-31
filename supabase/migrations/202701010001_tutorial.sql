-- Existing profiles skip automatic onboarding. Only future inserts are pending.
ALTER TABLE public.players ADD COLUMN tutorial_status text NOT NULL DEFAULT 'skipped';
ALTER TABLE public.players ALTER COLUMN tutorial_status SET DEFAULT 'pending';
