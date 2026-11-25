-- Supabase Migration: 20261123000001_create_hex_scores.sql
-- Description: Create hex_scores table with PostGIS, RLS, indexes, and GeoJSON RPC function

-- 1. Enable PostGIS extension
CREATE EXTENSION IF NOT EXISTS postgis;

-- 2. Create hex_scores table
CREATE TABLE IF NOT EXISTS hex_scores (
    h3_index TEXT PRIMARY KEY,
    geom GEOMETRY(Polygon, 4326) NOT NULL,
    kabupaten TEXT,
    kecamatan TEXT,
    desa TEXT,
    building_count INTEGER NOT NULL DEFAULT 0,
    population NUMERIC NOT NULL DEFAULT 0,
    trigger_count INTEGER NOT NULL DEFAULT 0,
    trigger_breakdown JSONB NOT NULL DEFAULT '{"kampus": 0, "sekolah": 0, "kantor": 0, "hotel": 0, "kuliner": 0}'::jsonb,
    ookla_avg_down_kbps NUMERIC,
    ookla_missing BOOLEAN NOT NULL DEFAULT false,
    c_building REAL NOT NULL DEFAULT 0,
    c_population REAL NOT NULL DEFAULT 0,
    c_trigger REAL NOT NULL DEFAULT 0,
    c_internet_gap REAL NOT NULL DEFAULT 0,
    excluded BOOLEAN NOT NULL DEFAULT false,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Indexes for spatial queries, administrative filtering, and performance
CREATE INDEX IF NOT EXISTS hex_scores_geom_idx ON hex_scores USING GIST (geom);
CREATE INDEX IF NOT EXISTS hex_scores_kabupaten_idx ON hex_scores (kabupaten);
CREATE INDEX IF NOT EXISTS hex_scores_kecamatan_idx ON hex_scores (kecamatan);
CREATE INDEX IF NOT EXISTS hex_scores_excluded_idx ON hex_scores (excluded);

-- 4. Row Level Security (RLS)
ALTER TABLE hex_scores ENABLE ROW LEVEL SECURITY;

-- Allow SELECT for public (anon) and authenticated users
DROP POLICY IF EXISTS "Allow public read access" ON hex_scores;
CREATE POLICY "Allow public read access" ON hex_scores
    FOR SELECT
    TO anon, authenticated
    USING (true);

-- No INSERT/UPDATE/DELETE policies for anon: by default denied.
-- Writes are only permitted via service_role key (which bypasses RLS in Supabase).

-- 5. RPC Function: get_hexes_geojson()
-- Returns a single GeoJSON FeatureCollection bypassing the default 1000-row PostgREST limit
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
          'geometry', ST_AsGeoJSON(geom)::jsonb,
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
            'excluded', excluded
          )
        )
      ),
      '[]'::jsonb
    )
  )
  FROM hex_scores;
$$;

-- Grant EXECUTE on get_hexes_geojson to anon and authenticated
GRANT EXECUTE ON FUNCTION get_hexes_geojson() TO anon, authenticated;
