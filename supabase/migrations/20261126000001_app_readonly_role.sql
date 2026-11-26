-- Supabase Migration: 20261126000001_app_readonly_role.sql
-- Creates least-privilege read-only role `app_readonly` for web API servers.
-- Password MUST be set separately via SQL Editor:
--   ALTER ROLE app_readonly PASSWORD '<strong-secret>';
-- Never commit credentials to the repository.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_readonly') THEN
    CREATE ROLE app_readonly LOGIN;
  END IF;
END $$;

ALTER ROLE app_readonly SET search_path = public, extensions;
GRANT USAGE ON SCHEMA public TO app_readonly;
GRANT SELECT ON public.hex_scores, public.poi_places TO app_readonly;
GRANT EXECUTE ON FUNCTION public.get_hexes_geojson() TO app_readonly;

-- Allow postgres role to SET ROLE app_readonly in verification scripts when on Supabase PG15+
DO $$
BEGIN
  EXECUTE 'GRANT app_readonly TO postgres';
EXCEPTION WHEN others THEN
  NULL;
END $$;

-- RLS policies for app_readonly (RLS is enabled on both tables)
DROP POLICY IF EXISTS "app_readonly read hex_scores" ON public.hex_scores;
CREATE POLICY "app_readonly read hex_scores"
    ON public.hex_scores
    FOR SELECT
    TO app_readonly
    USING (true);

DROP POLICY IF EXISTS "app_readonly read poi_places" ON public.poi_places;
CREATE POLICY "app_readonly read poi_places"
    ON public.poi_places
    FOR SELECT
    TO app_readonly
    USING (true);
