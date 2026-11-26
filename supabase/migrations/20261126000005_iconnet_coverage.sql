-- Supabase Migration: 20261126000005_iconnet_coverage.sql
-- Adds aggregated ICONNET internal RFS/SITAC/FAT coverage status columns per H3 hexagon
-- and updates get_hexes_compact() to v2 tuple schema (backward compatible with v1 static fallback).

ALTER TABLE public.hex_scores
  ADD COLUMN IF NOT EXISTS rfs_pct double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sitac_pct double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fat_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS iconnet_status text NOT NULL DEFAULT 'uncovered';

CREATE OR REPLACE FUNCTION public.get_hexes_compact(include_ookla boolean DEFAULT false)
RETURNS jsonb
LANGUAGE sql
STABLE
PARALLEL SAFE
AS $$
  SELECT jsonb_build_object(
    'v', 2,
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
          excluded,
          round(rfs_pct::numeric, 3),
          round(sitac_pct::numeric, 3),
          fat_count,
          iconnet_status
        )
        ORDER BY h3_index
      ),
      '[]'::jsonb
    )
  )
  FROM public.hex_scores;
$$;

GRANT EXECUTE ON FUNCTION public.get_hexes_compact(boolean) TO anon, authenticated, app_readonly;
