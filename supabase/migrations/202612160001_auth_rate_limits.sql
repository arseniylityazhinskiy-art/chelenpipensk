BEGIN;

CREATE TABLE public.auth_rate_limits (
    key_hash bytea PRIMARY KEY CHECK (octet_length(key_hash) = 32),
    window_started_at timestamptz NOT NULL,
    request_count integer NOT NULL CHECK (request_count > 0),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX auth_rate_limits_window_started_idx
    ON public.auth_rate_limits (window_started_at);

-- This internal table is accessed only through the server-side pg connection.
-- Keep RLS disabled and grant only the table operations used by the rate limiter.
ALTER TABLE public.auth_rate_limits DISABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.auth_rate_limits FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO chelenpipensk_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.auth_rate_limits TO chelenpipensk_app;

COMMIT;
