"""
07_load_supabase.py
Upsert processed Bali H3 hexagons from data/hex_final.parquet
into Supabase PostGIS hex_scores table.
Idempotent: updates existing records on conflict (h3_index).
"""

import os
import time
import json
import requests
from pathlib import Path
import psycopg2
from psycopg2.extras import execute_values
import geopandas as gpd

from config import DATA_DIR, DATABASE_URL

def load_to_supabase():
    print("=== 07_load_supabase: Loading Bali Hexagons into Supabase PostGIS ===")
    start_time = time.time()

    final_file = DATA_DIR / "hex_final.parquet"
    if not final_file.exists():
        raise FileNotFoundError(f"Final hex file not found: {final_file}. Run 06_build_hex.py first.")

    print(f"Loading {final_file.name}...")
    gdf = gpd.read_parquet(final_file)
    print(f"Read {len(gdf):,} hexagons.")

    print(f"Connecting to Supabase PostGIS via Pooler...")
    conn = psycopg2.connect(DATABASE_URL)
    conn.autocommit = False
    cur = conn.cursor()

    print("Preparing batch tuples...")
    tuples = []
    for _, row in gdf.iterrows():
        tb = row["trigger_breakdown"]
        if isinstance(tb, dict):
            tb_str = json.dumps(tb)
        elif isinstance(tb, str):
            tb_str = tb
        else:
            tb_str = "{}"

        ookla_speed = float(row["ookla_avg_down_kbps"]) if row["ookla_avg_down_kbps"] is not None and not (isinstance(row["ookla_avg_down_kbps"], float) and row["ookla_avg_down_kbps"] != row["ookla_avg_down_kbps"]) else None

        tuples.append((
            row["h3_index"],
            row["geometry"].wkt,
            row["kabupaten"],
            row["kecamatan"],
            row["desa"],
            int(row["building_count"]),
            float(row["population"]),
            int(row["trigger_count"]),
            tb_str,
            ookla_speed,
            bool(row["ookla_missing"]),
            float(row["c_building"]),
            float(row["c_population"]),
            float(row["c_trigger"]),
            float(row["c_internet_gap"]),
            int(row["pln_infra_count"]),
            int(row["cell_tower_count"]),
            int(row["bps_spending"]),
            float(row["c_pln"]),
            float(row["c_economy"]),
            bool(row["excluded"]),
            float(row.get("rfs_pct", 0.0)),
            float(row.get("sitac_pct", 0.0)),
            int(row.get("fat_count", 0)),
            str(row.get("iconnet_status", "uncovered")),
        ))

    insert_query = """
    INSERT INTO hex_scores (
        h3_index,
        geom,
        kabupaten,
        kecamatan,
        desa,
        building_count,
        population,
        trigger_count,
        trigger_breakdown,
        ookla_avg_down_kbps,
        ookla_missing,
        c_building,
        c_population,
        c_trigger,
        c_internet_gap,
        pln_infra_count,
        cell_tower_count,
        bps_spending,
        c_pln,
        c_economy,
        excluded,
        rfs_pct,
        sitac_pct,
        fat_count,
        iconnet_status,
        updated_at
    ) VALUES %s
    ON CONFLICT (h3_index) DO UPDATE SET
        geom = EXCLUDED.geom,
        kabupaten = EXCLUDED.kabupaten,
        kecamatan = EXCLUDED.kecamatan,
        desa = EXCLUDED.desa,
        building_count = EXCLUDED.building_count,
        population = EXCLUDED.population,
        trigger_count = EXCLUDED.trigger_count,
        trigger_breakdown = EXCLUDED.trigger_breakdown,
        ookla_avg_down_kbps = EXCLUDED.ookla_avg_down_kbps,
        ookla_missing = EXCLUDED.ookla_missing,
        c_building = EXCLUDED.c_building,
        c_population = EXCLUDED.c_population,
        c_trigger = EXCLUDED.c_trigger,
        c_internet_gap = EXCLUDED.c_internet_gap,
        pln_infra_count = EXCLUDED.pln_infra_count,
        cell_tower_count = EXCLUDED.cell_tower_count,
        bps_spending = EXCLUDED.bps_spending,
        c_pln = EXCLUDED.c_pln,
        c_economy = EXCLUDED.c_economy,
        excluded = EXCLUDED.excluded,
        rfs_pct = EXCLUDED.rfs_pct,
        sitac_pct = EXCLUDED.sitac_pct,
        fat_count = EXCLUDED.fat_count,
        iconnet_status = EXCLUDED.iconnet_status,
        updated_at = now();
    """

    template = "(%s, ST_GeomFromText(%s, 4326), %s, %s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, now())"

    batch_size = 500
    total_tuples = len(tuples)
    print(f"Executing upsert in batches of {batch_size}...")

    for i in range(0, total_tuples, batch_size):
        batch = tuples[i : i + batch_size]
        execute_values(cur, insert_query, batch, template=template, page_size=batch_size)
        conn.commit()
        if (i + len(batch)) % 2000 == 0 or (i + len(batch)) == total_tuples:
            print(f"  Upserted {i + len(batch):,} / {total_tuples:,} rows ({time.time() - start_time:.1f}s)...")

    print("Verifying database state...")
    cur.execute("SELECT count(*) FROM hex_scores;")
    db_count = cur.fetchone()[0]
    print(f"Total rows in hex_scores table: {db_count:,}")

    print("Testing RPC get_hexes_geojson() on full Bali dataset...")
    rpc_start = time.time()
    cur.execute("SELECT get_hexes_geojson();")
    geojson_res = cur.fetchone()[0]
    features = geojson_res.get("features", [])
    print(f"RPC get_hexes_geojson() executed in {time.time() - rpc_start:.2f}s! Returned {len(features):,} features.")
    if len(features) > 0:
        sample_props = features[0].get("properties", {})
        print("Sample properties in RPC output:")
        print(f"  h3_index: {sample_props.get('h3_index')}")
        print(f"  c_pln: {sample_props.get('c_pln')}, pln_infra_count: {sample_props.get('pln_infra_count')}")
        print(f"  c_economy: {sample_props.get('c_economy')}, bps_spending: {sample_props.get('bps_spending')}")

    cur.close()
    conn.close()

    # Trigger Next.js on-demand cache revalidation when configured
    reval_url = os.getenv("APP_REVALIDATE_URL")
    reval_secret = os.getenv("REVALIDATE_SECRET")
    if reval_url and reval_secret:
        try:
            resp = requests.post(reval_url, headers={"x-revalidate-secret": reval_secret}, timeout=15)
            print(f"Triggered app cache revalidation ({reval_url}) -> HTTP {resp.status_code}")
        except Exception as rev_err:
            print(f"Warning: failed to trigger revalidation: {rev_err}")

    print(f"\nLoad completed successfully in {time.time() - start_time:.1f}s.")

if __name__ == "__main__":
    load_to_supabase()
