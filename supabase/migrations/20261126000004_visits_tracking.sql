-- Supabase Migration: 20261126000004_visits_tracking.sql
-- Adds sales canvassing feedback table `visits` (D2) with public read-only policy
-- and narrowly scoped write permissions for app_readonly (only after PIN-cookie verification in /api/visits).

CREATE TABLE IF NOT EXISTS public.visits (
  id bigserial PRIMARY KEY,
  poi_id text NOT NULL UNIQUE,
  h3_index text NOT NULL,
  status text NOT NULL CHECK (status IN ('belum', 'dikunjungi', 'tertarik', 'closing', 'ditolak')),
  note text NOT NULL DEFAULT '',
  visited_at timestamptz NOT NULL DEFAULT now(),
  rep_label text NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_visits_h3 ON public.visits (h3_index);
CREATE INDEX IF NOT EXISTS idx_visits_status ON public.visits (status);

ALTER TABLE public.visits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read access on visits" ON public.visits;
CREATE POLICY "Allow public read access on visits"
  ON public.visits FOR SELECT
  TO anon, authenticated
  USING (true);

GRANT SELECT ON public.visits TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.visits TO app_readonly;
GRANT USAGE, SELECT ON SEQUENCE public.visits_id_seq TO app_readonly;
