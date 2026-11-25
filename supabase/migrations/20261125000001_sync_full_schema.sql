-- Supabase Migration: 20261125000001_sync_full_schema.sql
-- Synchronizes 6-layer columns on hex_scores, poi_places table, indexes, RLS,
-- and optimizes get_hexes_geojson() precision to 5 decimal places (~1.1m).

-- 1. Add missing columns to hex_scores idempotently
ALTER TABLE hex_scores ADD COLUMN IF NOT EXISTS pln_infra_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE hex_scores ADD COLUMN IF NOT EXISTS cell_tower_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE hex_scores ADD COLUMN IF NOT EXISTS bps_spending INTEGER NOT NULL DEFAULT 0;
ALTER TABLE hex_scores ADD COLUMN IF NOT EXISTS c_pln DOUBLE PRECISION NOT NULL DEFAULT 0.5;
ALTER TABLE hex_scores ADD COLUMN IF NOT EXISTS c_economy DOUBLE PRECISION NOT NULL DEFAULT 0.5;

-- 2. Ensure poi_places table, indexes, and RLS exist
CREATE TABLE IF NOT EXISTS poi_places (
    id TEXT PRIMARY KEY,
    h3_index TEXT NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    lat DOUBLE PRECISION NOT NULL,
    lon DOUBLE PRECISION NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_poi_places_h3 ON poi_places (h3_index);
CREATE INDEX IF NOT EXISTS idx_poi_places_h3_cat ON poi_places (h3_index, category);

ALTER TABLE poi_places ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read access on poi_places" ON poi_places;
CREATE POLICY "Allow public read access on poi_places" ON poi_places
    FOR SELECT
    TO anon, authenticated
    USING (true);

GRANT SELECT ON poi_places TO anon, authenticated;

-- 3. Optimize get_hexes_geojson() with 5-decimal precision (~1.1m accuracy, ~35% smaller payload)
CREATE OR REPLACE FUNCTION get_hexes_geojson()
RETURNS JSONB
LANGUAGE sql
STABLE
PARALLEL SAFE
AS $$
  SELECT jsonb_build_object(
    'type', 'FeatureCollection',
    'features', COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'type', 'Feature',
          'id', h3_index,
          'geometry', ST_AsGeoJSON(geom, 5)::jsonb,
          'properties', jsonb_build_object(
            'h3_index', h3_index,
            'kabupaten', kabupaten,
            'kecamatan', kecamatan,
            'desa', desa,
            'building_count', building_count,
            'population', population,
            'trigger_count', trigger_count,
            'trigger_breakdown', trigger_breakdown,
            'ookla_avg_down_kbps', ookla_avg_down_kbps,
            'ookla_missing', ookla_missing,
            'c_building', c_building,
            'c_population', c_population,
            'c_trigger', c_trigger,
            'c_internet_gap', c_internet_gap,
            'pln_infra_count', pln_infra_count,
            'cell_tower_count', cell_tower_count,
            'bps_spending', bps_spending,
            'c_pln', c_pln,
            'c_economy', c_economy,
            'excluded', excluded
          )
        )
      ),
      '[]'::jsonb
    )
  )
  FROM hex_scores;
$$;

GRANT EXECUTE ON FUNCTION get_hexes_geojson() TO anon, authenticated;
