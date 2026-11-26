"""
05_ookla.py
Download and aggregate Ookla Speedtest Open Data (fixed and mobile performance tiles)
per H3 resolution 8 hexagon across Bali.
Discovers latest available quarter dynamically (or uses OOKLA_YEAR/OOKLA_QUARTER env),
records total ookla_tests and speed_source per hexagon.
Saves: data/hex_ookla.parquet
"""

import math
import time
from datetime import datetime, timezone
from typing import Dict, Tuple
import requests
import duckdb
import pandas as pd
import h3

from config import DATA_DIR, BALI_BBOX, H3_RESOLUTION, OOKLA_YEAR, OOKLA_QUARTER


def ookla_url(kind: str, year: int, quarter: int) -> str:
    month = {1: "01", 2: "04", 3: "07", 4: "10"}[quarter]
    return (
        f"https://ookla-open-data.s3.amazonaws.com/parquet/performance/type={kind}/"
        f"year={year}/quarter={quarter}/{year}-{month}-01_performance_{kind}_tiles.parquet"
    )


def resolve_ookla_quarter() -> Tuple[int, int]:
    """Return configured (year, quarter) or discover newest published quarter via HEAD."""
    if OOKLA_YEAR and OOKLA_QUARTER:
        return int(OOKLA_YEAR), int(OOKLA_QUARTER)

    now = datetime.now(timezone.utc)
    cur_q = (now.month - 1) // 3 + 1
    y, q = now.year, cur_q

    for _ in range(12):
        fixed_u = ookla_url("fixed", y, q)
        mobile_u = ookla_url("mobile", y, q)
        try:
            rf = requests.head(fixed_u, timeout=8)
            rm = requests.head(mobile_u, timeout=8)
            if rf.status_code == 200 and rm.status_code == 200:
                return y, q
        except requests.RequestException:
            pass
        q -= 1
        if q == 0:
            q = 4
            y -= 1

    raise RuntimeError("No published Ookla parquet quarter found in the last 12 quarters.")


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


def aggregate_tiles(df_raw: pd.DataFrame) -> Tuple[Dict[str, float], Dict[str, int]]:
    hex_tests: Dict[str, int] = {}
    hex_weighted_speed: Dict[str, float] = {}

    for _, row in df_raw.iterrows():
        lat, lon = quadkey_to_latlon(row["quadkey"])
        if BALI_BBOX["west"] <= lon <= BALI_BBOX["east"] and BALI_BBOX["south"] <= lat <= BALI_BBOX["north"]:
            h = h3.latlng_to_cell(lat, lon, H3_RESOLUTION)
            tests = int(row["tests"])
            speed = float(row["avg_d_kbps"])
            hex_tests[h] = hex_tests.get(h, 0) + tests
            hex_weighted_speed[h] = hex_weighted_speed.get(h, 0.0) + (speed * tests)

    speeds = {
        h: round(hex_weighted_speed[h] / hex_tests[h], 1)
        for h in hex_tests
        if hex_tests[h] > 0
    }
    return speeds, hex_tests


def process_ookla_speed():
    print("=== 05_ookla: Aggregating Ookla Open Data Speedtest Tiles ===")
    start_time = time.time()

    base_hex_file = DATA_DIR / "bali_hex_base.parquet"
    if not base_hex_file.exists():
        raise FileNotFoundError(f"Base hexagons not found: {base_hex_file}. Run 01_boundaries.py first.")

    year, quarter = resolve_ookla_quarter()
    fixed_url = ookla_url("fixed", year, quarter)
    mobile_url = ookla_url("mobile", year, quarter)
    print(f"Selected Ookla dataset quarter: {year} Q{quarter}")

    df_base = pd.read_parquet(base_hex_file)
    print(f"Loaded {len(df_base):,} base Bali hexagons.")

    con = duckdb.connect()
    con.execute("INSTALL httpfs; LOAD httpfs;")
    con.execute("SET s3_region='us-west-2';")

    print("Fetching Ookla fixed broadband tiles for Bali (quadkey 310102%)...")
    df_fixed_raw = con.execute(
        f"""
        SELECT quadkey, avg_d_kbps, tests
        FROM read_parquet('{fixed_url}')
        WHERE quadkey LIKE '310102%'
        """
    ).df()
    print(f"Retrieved {len(df_fixed_raw):,} raw fixed tiles.")
    fixed_speeds, fixed_tests = aggregate_tiles(df_fixed_raw)
    print(f"Fixed speed data covers {len(fixed_speeds):,} hexagons.")

    print("Fetching Ookla mobile network tiles for fallback (quadkey 310102%)...")
    df_mobile_raw = con.execute(
        f"""
        SELECT quadkey, avg_d_kbps, tests
        FROM read_parquet('{mobile_url}')
        WHERE quadkey LIKE '310102%'
        """
    ).df()
    print(f"Retrieved {len(df_mobile_raw):,} raw mobile tiles.")
    mobile_speeds, mobile_tests = aggregate_tiles(df_mobile_raw)
    print(f"Mobile speed data covers {len(mobile_speeds):,} hexagons.")

    results = []
    fixed_count = 0
    mobile_fallback_count = 0
    missing_count = 0

    for h_idx in df_base["h3_index"]:
        if h_idx in fixed_speeds:
            results.append({
                "h3_index": h_idx,
                "ookla_avg_down_kbps": fixed_speeds[h_idx],
                "ookla_tests": fixed_tests[h_idx],
                "ookla_missing": False,
                "speed_source": "fixed",
            })
            fixed_count += 1
        elif h_idx in mobile_speeds:
            results.append({
                "h3_index": h_idx,
                "ookla_avg_down_kbps": mobile_speeds[h_idx],
                "ookla_tests": mobile_tests[h_idx],
                "ookla_missing": False,
                "speed_source": "mobile",
            })
            mobile_fallback_count += 1
        else:
            results.append({
                "h3_index": h_idx,
                "ookla_avg_down_kbps": None,
                "ookla_tests": 0,
                "ookla_missing": True,
                "speed_source": "missing",
            })
            missing_count += 1

    df_result = pd.DataFrame(results)
    output_parquet = DATA_DIR / "hex_ookla.parquet"
    df_result.to_parquet(output_parquet, index=False)

    print(f"\nProcessing complete in {time.time() - start_time:.1f}s.")
    print(f"\n--- Summary 05_ookla ({year} Q{quarter}) ---")
    print(f"Fixed broadband coverage: {fixed_count:,} ({fixed_count/len(df_base)*100:.1f}%)")
    print(f"Mobile fallback coverage: {mobile_fallback_count:,} ({mobile_fallback_count/len(df_base)*100:.1f}%)")
    print(f"Missing Ookla data: {missing_count:,} ({missing_count/len(df_base)*100:.1f}%)")
    valid_speeds = df_result[df_result["ookla_avg_down_kbps"].notna()]["ookla_avg_down_kbps"]
    if len(valid_speeds) > 0:
        print(f"Median download speed: {valid_speeds.median() / 1000:.1f} Mbps")
    print(f"Saved: {output_parquet}")


if __name__ == "__main__":
    process_ookla_speed()
