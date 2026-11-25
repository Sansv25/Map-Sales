"""
02_buildings.py
Download and count buildings per H3 resolution 8 hexagon in Bali
using Overture Maps Foundation buildings theme (CDLA-Permissive-2.0).
Saves: data/hex_buildings.parquet
"""

import time
from collections import Counter
from pathlib import Path
import pandas as pd
import overturemaps
import h3

from config import DATA_DIR, BALI_BBOX_TUPLE, H3_RESOLUTION

def count_buildings():
    print("=== 02_buildings: Aggregating Overture Maps Buildings ===")
    start_time = time.time()
    
    base_hex_file = DATA_DIR / "bali_hex_base.parquet"
    if not base_hex_file.exists():
        raise FileNotFoundError(f"Base hexagons not found: {base_hex_file}. Run 01_boundaries.py first.")
    
    df_base = pd.read_parquet(base_hex_file)
    print(f"Loaded {len(df_base):,} base Bali hexagons.")

    bbox = BALI_BBOX_TUPLE # (minx, miny, maxx, maxy) -> (west, south, east, north)
    print(f"Streaming buildings within bbox: {bbox}...")
    
    reader = overturemaps.record_batch_reader("building", bbox)
    hex_counts = Counter()
    total_buildings = 0
    batch_idx = 0

    for batch in reader:
        batch_idx += 1
        bbox_col = batch.column("bbox")
        xmins = bbox_col.field("xmin").to_numpy()
        xmaxs = bbox_col.field("xmax").to_numpy()
        ymins = bbox_col.field("ymin").to_numpy()
        ymaxs = bbox_col.field("ymax").to_numpy()

        lons = (xmins + xmaxs) / 2.0
        lats = (ymins + ymaxs) / 2.0

        for lat, lon in zip(lats, lons):
            h = h3.latlng_to_cell(lat, lon, H3_RESOLUTION)
            hex_counts[h] += 1

        total_buildings += len(batch)
        if batch_idx % 25 == 0:
            print(f"  Processed {total_buildings:,} buildings across {len(hex_counts):,} hexagons ({time.time() - start_time:.1f}s)...")

    print(f"Streaming complete: {total_buildings:,} buildings found in {time.time() - start_time:.1f}s.")

    # Map counts onto Bali base hexagons
    df_base["building_count"] = df_base["h3_index"].map(hex_counts).fillna(0).astype(int)

    output_parquet = DATA_DIR / "hex_buildings.parquet"
    df_result = df_base[["h3_index", "building_count"]].copy()
    df_result.to_parquet(output_parquet)

    print("\n--- Summary 02_buildings ---")
    print(f"Total buildings in Bali: {df_result['building_count'].sum():,}")
    print(f"Hexagons with >= 1 building: {(df_result['building_count'] > 0).sum():,} / {len(df_result):,}")
    print(f"Hexagons with >= 10 buildings (threshold): {(df_result['building_count'] >= 10).sum():,}")
    print(f"Max buildings in a single hex: {df_result['building_count'].max():,}")
    print(f"Median buildings (in populated hexes): {df_result[df_result['building_count'] > 0]['building_count'].median():.0f}")
    print(f"Saved: {output_parquet}")
    print("-----------------------------\n")

if __name__ == "__main__":
    count_buildings()
