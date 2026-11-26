-- Supabase Migration: 20261126000002_get_hexes_compact.sql
-- Adds compact tuple RPC get_hexes_compact(include_ookla) that omits redundant GeoJSON
-- polygon vertices (client builds exact H3 res 8 rings via h3-js) to shrink payload size.

CREATE OR REPLACE FUNCTION public.get_hexes_compact(include_ookla boolean DEFAULT false)
RETURNS jsonb
LANGUAGE sql
STABLE
PARALLEL SAFE
AS $$
  SELECT jsonb_build_object(
    'v', 1,
    'updated_at', max(updated_at),
    'rows', COALESCE(
      jsonb_agg(
        jsonb_build_array(
          h3_index,
          kabupaten,
          kecamatan,
          building_count,
          round(population)::int,
          trigger_count,
          trigger_breakdown,
          CASE WHEN include_ookla THEN ookla_avg_down_kbps ELSE NULL END,
          CASE WHEN include_ookla THEN ookla_missing ELSE true END,
          c_building,
          c_population,
          c_trigger,
          CASE WHEN include_ookla THEN c_internet_gap ELSE 0.5 END,
          c_pln,
          c_economy,
          pln_infra_count,
          bps_spending,
          excluded
        )
        ORDER BY h3_index
      ),
      '[]'::jsonb
    )
  )
  FROM public.hex_scores;
$$;

GRANT EXECUTE ON FUNCTION public.get_hexes_compact(boolean) TO anon, authenticated, app_readonly;
