"""
05_ookla.py
Download and aggregate Ookla Speedtest Open Data (fixed and mobile performance tiles)
per H3 resolution 8 hexagon across Bali.
Prioritizes fixed broadband speed, falling back to mobile speed where fixed is absent.
Marks ookla_missing = True when no speed test data is recorded.
Saves: data/hex_ookla.parquet
"""

import math
import time
from pathlib import Path
import duckdb
import pandas as pd
import h3

from config import DATA_DIR, BALI_BBOX, H3_RESOLUTION

OOKLA_FIXED_URL = "https://ookla-open-data.s3.amazonaws.com/parquet/performance/type=fixed/year=2024/quarter=4/2024-10-01_performance_fixed_tiles.parquet"
OOKLA_MOBILE_URL = "https://ookla-open-data.s3.amazonaws.com/parquet/performance/type=mobile/year=2024/quarter=4/2024-10-01_performance_mobile_tiles.parquet"

def quadkey_to_latlon(quadkey: str):
    """Convert zoom-16 quadkey to centroid lat, lon."""
    xtile = 0
    ytile = 0
    zoom = len(quadkey)
    for i in range(zoom):
        mask = 1 << (zoom - 1 - i)
        digit = int(quadkey[i])
        if digit & 1:
            xtile |= mask
        if digit & 2:
            ytile |= mask
    n = 2.0 ** zoom
    lon = (xtile + 0.5) / n * 360.0 - 180.0
    lat_rad = math.atan(math.sinh(math.pi * (1.0 - 2.0 * (ytile + 0.5) / n)))
    lat = math.degrees(lat_rad)
    return lat, lon

def process_ookla_speed():
    print("=== 05_ookla: Aggregating Ookla Open Data Speedtest Tiles ===")
    start_time = time.time()

    base_hex_file = DATA_DIR / "bali_hex_base.parquet"
    if not base_hex_file.exists():
        raise FileNotFoundError(f"Base hexagons not found: {base_hex_file}. Run 01_boundaries.py first.")

    df_base = pd.read_parquet(base_hex_file)
    print(f"Loaded {len(df_base):,} base Bali hexagons.")

    con = duckdb.connect()
    con.execute("INSTALL httpfs; LOAD httpfs;")
    con.execute("SET s3_region='us-west-2';")

    # 1. Fetch fixed tiles
    print("Fetching Ookla fixed broadband tiles for Bali (quadkey 310102%)...")
    df_fixed_raw = con.execute(f"""
        SELECT quadkey, avg_d_kbps, tests
        FROM read_parquet('{OOKLA_FIXED_URL}')
        WHERE quadkey LIKE '310102%'
    """).df()
    print(f"Retrieved {len(df_fixed_raw):,} raw fixed tiles.")

    fixed_hex_tests = {}
    fixed_hex_weighted_speed = {}

    for _, row in df_fixed_raw.iterrows():
        lat, lon = quadkey_to_latlon(row["quadkey"])
        if BALI_BBOX["west"] <= lon <= BALI_BBOX["east"] and BALI_BBOX["south"] <= lat <= BALI_BBOX["north"]:
            h = h3.latlng_to_cell(lat, lon, H3_RESOLUTION)
            tests = int(row["tests"])
            speed = float(row["avg_d_kbps"])
            fixed_hex_tests[h] = fixed_hex_tests.get(h, 0) + tests
            fixed_hex_weighted_speed[h] = fixed_hex_weighted_speed.get(h, 0.0) + (speed * tests)

    fixed_speeds = {
        h: round(fixed_hex_weighted_speed[h] / fixed_hex_tests[h], 1)
        for h in fixed_hex_tests
    }
    print(f"Fixed speed data covers {len(fixed_speeds):,} hexagons.")

    # 2. Fetch mobile tiles for fallback
    print("Fetching Ookla mobile network tiles for fallback (quadkey 310102%)...")
    df_mobile_raw = con.execute(f"""
        SELECT quadkey, avg_d_kbps, tests
        FROM read_parquet('{OOKLA_MOBILE_URL}')
        WHERE quadkey LIKE '310102%'
    """).df()
    print(f"Retrieved {len(df_mobile_raw):,} raw mobile tiles.")

    mobile_hex_tests = {}
    mobile_hex_weighted_speed = {}

    for _, row in df_mobile_raw.iterrows():
        lat, lon = quadkey_to_latlon(row["quadkey"])
        if BALI_BBOX["west"] <= lon <= BALI_BBOX["east"] and BALI_BBOX["south"] <= lat <= BALI_BBOX["north"]:
            h = h3.latlng_to_cell(lat, lon, H3_RESOLUTION)
            tests = int(row["tests"])
            speed = float(row["avg_d_kbps"])
            mobile_hex_tests[h] = mobile_hex_tests.get(h, 0) + tests
            mobile_hex_weighted_speed[h] = mobile_hex_weighted_speed.get(h, 0.0) + (speed * tests)

    mobile_speeds = {
        h: round(mobile_hex_weighted_speed[h] / mobile_hex_tests[h], 1)
        for h in mobile_hex_tests
    }
    print(f"Mobile speed data covers {len(mobile_speeds):,} hexagons.")

    # 3. Combine with base hexagons: fixed -> mobile fallback -> missing
    results = []
    fixed_count = 0
    mobile_fallback_count = 0
    missing_count = 0

    for h_idx in df_base["h3_index"]:
        if h_idx in fixed_speeds:
            results.append({
                "h3_index": h_idx,
                "ookla_avg_down_kbps": fixed_speeds[h_idx],
                "ookla_missing": False,
                "speed_source": "fixed",
            })
            fixed_count += 1
        elif h_idx in mobile_speeds:
            results.append({
                "h3_index": h_idx,
                "ookla_avg_down_kbps": mobile_speeds[h_idx],
                "ookla_missing": False,
                "speed_source": "mobile",
            })
            mobile_fallback_count += 1
        else:
            results.append({
                "h3_index": h_idx,
                "ookla_avg_down_kbps": None,
                "ookla_missing": True,
                "speed_source": "missing",
            })
            missing_count += 1

    df_result = pd.DataFrame(results)
    output_parquet = DATA_DIR / "hex_ookla.parquet"
    df_result.to_parquet(output_parquet)

    print(f"\nProcessing complete in {time.time() - start_time:.1f}s.")
    print("\n--- Summary 05_ookla ---")
    print(f"Fixed broadband coverage: {fixed_count:,} ({fixed_count/len(df_base)*100:.1f}%)")
    print(f"Mobile fallback coverage: {mobile_fallback_count:,} ({mobile_fallback_count/len(df_base)*100:.1f}%)")
    print(f"Total hexagons with Ookla data: {fixed_count + mobile_fallback_count:,} ({(fixed_count + mobile_fallback_count)/len(df_base)*100:.1f}%)")
    print(f"Missing Ookla data: {missing_count:,} ({missing_count/len(df_base)*100:.1f}%)")
    valid_speeds = df_result[df_result["ookla_avg_down_kbps"].notna()]["ookla_avg_down_kbps"]
    print(f"Median download speed: {valid_speeds.median() / 1000:.1f} Mbps")
    print(f"Min download speed: {valid_speeds.min() / 1000:.1f} Mbps")
    print(f"Max download speed: {valid_speeds.max() / 1000:.1f} Mbps")
    print(f"Saved: {output_parquet}")
    print("------------------------\n")

if __name__ == "__main__":
    process_ookla_speed()
