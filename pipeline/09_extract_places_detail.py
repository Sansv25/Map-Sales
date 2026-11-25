"""
pipeline/09_extract_places_detail.py
Extracts named places (hotels, villas, restaurants, cafes, offices, schools, campuses)
with exact coordinates and H3 index for Bali.
Saves: data/places_detail.parquet
"""

import sys
import time
from pathlib import Path
import pandas as pd
import overturemaps
import h3

sys.path.append(str(Path(__file__).parent))
from config import DATA_DIR, BALI_BBOX_TUPLE, H3_RESOLUTION
import importlib
trig = importlib.import_module("04_triggers")

def extract_places_detail():
    print("=== 09_extract_places_detail: Streaming Named Places in Bali ===")
    start_time = time.time()

    bbox = BALI_BBOX_TUPLE
    print(f"Streaming places within bbox: {bbox}...")
    reader = overturemaps.record_batch_reader("place", bbox)

    records = []
    total_places = 0
    matched = 0

    for batch in reader:
        total_places += len(batch)
        basics = batch.column("basic_category").to_pylist()
        taxs = batch.column("taxonomy").to_pylist()
        names = batch.column("names").to_pylist()
        ids = batch.column("id").to_pylist()
        bbox_col = batch.column("bbox")
        xmins = bbox_col.field("xmin").to_numpy()
        xmaxs = bbox_col.field("xmax").to_numpy()
        ymins = bbox_col.field("ymin").to_numpy()
        ymaxs = bbox_col.field("ymax").to_numpy()

        lons = (xmins + xmaxs) / 2.0
        lats = (ymins + ymaxs) / 2.0

        for pid, b_cat, tax, name_obj, lat, lon in zip(ids, basics, taxs, names, lats, lons):
            cat = trig.categorize_poi(b_cat, tax)
            primary_name = name_obj.get("primary") if isinstance(name_obj, dict) else None
            if cat and primary_name and len(primary_name.strip()) > 1:
                matched += 1
                h = h3.latlng_to_cell(lat, lon, H3_RESOLUTION)
                records.append({
                    "id": pid,
                    "h3_index": h,
                    "name": primary_name.strip(),
                    "category": cat,
                    "lat": round(float(lat), 6),
                    "lon": round(float(lon), 6),
                })

    print(f"Streaming complete: {matched:,} named places extracted from {total_places:,} total places ({time.time() - start_time:.1f}s).")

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
