BEGIN;

-- Catalog 1.6 restores the approved card names. Keep 1.5 immutable so
-- historical pack openings and collection rows retain their original release.
DO $catalog_registration$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.catalog_releases
        WHERE version = '1.6'
          AND (
              source IS DISTINCT FROM 'lib/catalog.json'
              OR content_hash IS DISTINCT FROM '27b5d3e396d08d6767be7f58901d608fc9db8ff33b217930014c9d33148ed8c7'
          )
    ) THEN
        RAISE EXCEPTION 'Catalog version 1.6 is already registered with different metadata';
    END IF;

    INSERT INTO public.catalog_releases (version, source, content_hash)
    VALUES (
        '1.6',
        'lib/catalog.json',
        '27b5d3e396d08d6767be7f58901d608fc9db8ff33b217930014c9d33148ed8c7'
    )
    ON CONFLICT (version) DO NOTHING;
END;
$catalog_registration$;

COMMIT;
