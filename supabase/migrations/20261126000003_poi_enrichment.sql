-- Supabase Migration: 20261126000003_poi_enrichment.sql
-- Adds contact, address, confidence, and operating_status columns on poi_places (D1)
-- and composite index for confidence-first, hash-diversified place ordering (C6).

ALTER TABLE public.poi_places
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS website text,
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS confidence real,
  ADD COLUMN IF NOT EXISTS operating_status text;

CREATE INDEX IF NOT EXISTS idx_poi_places_h3_conf
  ON public.poi_places (h3_index, confidence DESC NULLS LAST);
