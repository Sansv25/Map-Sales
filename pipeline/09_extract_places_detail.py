"""
pipeline/09_extract_places_detail.py
Extracts named, enriched places (phone, website, address, confidence, operating_status)
from Overture Places using the shared iter_places & categorize_poi rules so
sum(hex_triggers.trigger_count) matches len(places_detail) 1:1.
Saves: data/places_detail.parquet
"""

import importlib
import sys
import time
from pathlib import Path
import pandas as pd
import overturemaps
import h3

sys.path.append(str(Path(__file__).parent))
from config import DATA_DIR, BALI_BBOX_TUPLE, H3_RESOLUTION
from overture_utils import iter_places

trig = importlib.import_module("04_triggers")


def extract_places_detail():
    print("=== 09_extract_places_detail: Streaming Enriched Named Places in Bali ===")
    start_time = time.time()

    base_hex_file = DATA_DIR / "bali_hex_base.parquet"
    if not base_hex_file.exists():
        raise FileNotFoundError(f"Base hexagons not found: {base_hex_file}. Run 01_boundaries.py first.")

    base_hex_set = set(pd.read_parquet(base_hex_file)["h3_index"])
    bbox = BALI_BBOX_TUPLE
    print(f"Streaming places within bbox: {bbox}...")
    reader = overturemaps.record_batch_reader("place", bbox)

    records = []
    seen_ids = set()
    total_streamed = 0
    matched = 0

    for batch in reader:
        total_streamed += len(batch)
        for place in iter_places(batch):
            name = place["name"]
            if not name or len(name) <= 1:
                continue

            cat = trig.categorize_poi(place["basic_category"], place["taxonomy"])
            if not cat:
                continue

            h = h3.latlng_to_cell(place["lat"], place["lon"], H3_RESOLUTION)
            if h not in base_hex_set:
                continue

            pid = place["id"]
            if pid in seen_ids:
                continue
            seen_ids.add(pid)

            matched += 1
            records.append({
                "id": pid,
                "h3_index": h,
                "name": name,
                "category": cat,
                "lat": round(place["lat"], 6),
                "lon": round(place["lon"], 6),
                "phone": place["phone"],
                "website": place["website"],
                "address": place["address"],
                "confidence": place["confidence"],
                "operating_status": place["operating_status"],
            })

    print(f"Streaming complete: {matched:,} enriched places extracted from {total_streamed:,} total rows ({time.time() - start_time:.1f}s).")

    df = pd.DataFrame(records)
    output_parquet = DATA_DIR / "places_detail.parquet"
    df.to_parquet(output_parquet, index=False)
    print(f"Saved: {output_parquet} ({len(df):,} rows)")

    # Print breakdown
    print("\n--- Breakdown Kategori Tempat Terdeteksi di Bali ---")
    print(df["category"].value_counts())
    print("--------------------------------------------------\n")


if __name__ == "__main__":
    extract_places_detail()
