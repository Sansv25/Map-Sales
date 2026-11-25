"""
pipeline/08_pln_infrastructure.py
Aggregates Overture Maps Infrastructure (Power & Communication) per H3 resolution 8 hexagon in Bali.
Saves: data/hex_infrastructure.parquet
"""

import sys
import time
from collections import Counter
from pathlib import Path
import pandas as pd
import overturemaps
import h3

sys.path.append(str(Path(__file__).parent))
from config import DATA_DIR, BALI_BBOX_TUPLE, H3_RESOLUTION

def process_infrastructure():
    print("=== 08_infrastructure: Aggregating PLN Power & Cell Towers ===")
    start_time = time.time()

    base_hex_file = DATA_DIR / "bali_hex_base.parquet"
    if not base_hex_file.exists():
        raise FileNotFoundError(f"Base hexagons not found: {base_hex_file}")

    df_base = pd.read_parquet(base_hex_file)
    print(f"Loaded {len(df_base):,} base Bali hexagons.")

    print(f"Streaming infrastructure from Overture within bbox: {BALI_BBOX_TUPLE}...")
    reader = overturemaps.record_batch_reader("infrastructure", BALI_BBOX_TUPLE)

    pln_counts = Counter()
    cell_counts = Counter()
    total_infra = 0

    for batch in reader:
        subtypes = batch.column("subtype").to_pylist()
        classes = batch.column("class").to_pylist()
        bbox_col = batch.column("bbox")
        xmins = bbox_col.field("xmin").to_numpy()
        xmaxs = bbox_col.field("xmax").to_numpy()
        ymins = bbox_col.field("ymin").to_numpy()
        ymaxs = bbox_col.field("ymax").to_numpy()

        lons = (xmins + xmaxs) / 2.0
        lats = (ymins + ymaxs) / 2.0

        for lat, lon, subtype, cls in zip(lats, lons, subtypes, classes):
            total_infra += 1
            h = h3.latlng_to_cell(lat, lon, H3_RESOLUTION)

            # 1. PLN power infrastructure (power towers, lines, substations, transformers)
            if subtype == "power" or cls in ["power_tower", "power_line", "transformer", "substation", "portal"]:
                pln_counts[h] += 1

            # 2. Cell towers / telecom
            if subtype == "communication" or cls in ["mobile_phone_tower", "communication_tower"]:
                cell_counts[h] += 1

    print(f"Processed {total_infra:,} total infrastructure records.")
    print(f"Hexagons with PLN power assets: {len(pln_counts):,}")
    print(f"Hexagons with Cell Towers: {len(cell_counts):,}")

    # Build dataframe for all 8,700 base hexagons
    df_out = pd.DataFrame({"h3_index": df_base["h3_index"]})
    df_out["pln_infra_count"] = df_out["h3_index"].map(pln_counts).fillna(0).astype(int)
    df_out["cell_tower_count"] = df_out["h3_index"].map(cell_counts).fillna(0).astype(int)

    out_file = DATA_DIR / "hex_infrastructure.parquet"
    df_out.to_parquet(out_file, index=False)
    print(f"Saved: {out_file} ({time.time() - start_time:.2f}s)")

if __name__ == "__main__":
    process_infrastructure()
