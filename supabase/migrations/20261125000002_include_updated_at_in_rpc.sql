-- Supabase Migration: 20261125000002_include_updated_at_in_rpc.sql
-- Exposes updated_at timestamp on each hexagon feature in get_hexes_geojson()
-- so the UI can display when each hexagon's data was last updated.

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
            'excluded', excluded,
            'updated_at', updated_at
          )
        )
      ),
      '[]'::jsonb
    )
  )
  FROM hex_scores;
$$;

GRANT EXECUTE ON FUNCTION get_hexes_geojson() TO anon, authenticated;
