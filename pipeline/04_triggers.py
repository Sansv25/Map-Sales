"""
04_triggers.py
Extract and categorize POI triggers (kampus, sekolah, kantor, hotel, kuliner)
from Overture Maps Places theme across Bali.
Computes trigger_count and trigger_breakdown JSON per H3 hexagon.
Saves: data/hex_triggers.parquet
"""

import re
import time
import json
from collections import defaultdict
from pathlib import Path
import pandas as pd
import overturemaps
import h3

from config import DATA_DIR, BALI_BBOX_TUPLE, H3_RESOLUTION

_KAMPUS_RE = re.compile(r"\b(university|college|higher[_\s]education|kampus|vocational)\b")
_SEKOLAH_RE = re.compile(r"\b(school|elementary|secondary|high[_\s]school|education)\b")
_KANTOR_RE = re.compile(r"\b(office|corporate|government|bank|financial|coworking|administrative)\b")
_HOTEL_RE = re.compile(r"\b(hotel|resort|lodging|villa|guest[_\s]house|hostel|inn)\b")
_KULINER_RE = re.compile(r"\b(restaurant|cafe|food[_\s]and[_\s]drink|bar|coffee|bakery|fast[_\s]food|dining)\b")

def categorize_poi(basic_cat, taxonomy):
    basic = (basic_cat or "").lower()
    primary = (taxonomy.get("primary") or "").lower() if taxonomy else ""
    hierarchy = [h.lower() for h in (taxonomy.get("hierarchy") or [])] if taxonomy else []
    all_terms = " ".join([basic, primary] + hierarchy)

    # 1. Kampus / Higher Education
    if _KAMPUS_RE.search(all_terms):
        return "kampus"
    # 2. Sekolah
    if _SEKOLAH_RE.search(all_terms):
        return "sekolah"
    # 3. Kantor / Offices & Financial
    if _KANTOR_RE.search(all_terms):
        return "kantor"
    # 4. Hotel / Lodging & Villas
    if _HOTEL_RE.search(all_terms):
        return "hotel"
    # 5. Kuliner / Food & Drink
    if _KULINER_RE.search(all_terms):
        return "kuliner"
    return None

def extract_triggers():
    print("=== 04_triggers: Extracting POI Triggers from Overture Places ===")
    start_time = time.time()

    base_hex_file = DATA_DIR / "bali_hex_base.parquet"
    if not base_hex_file.exists():
        raise FileNotFoundError(f"Base hexagons not found: {base_hex_file}. Run 01_boundaries.py first.")

    df_base = pd.read_parquet(base_hex_file)
    print(f"Loaded {len(df_base):,} base Bali hexagons.")

    bbox = BALI_BBOX_TUPLE
    print(f"Streaming places within bbox: {bbox}...")
    reader = overturemaps.record_batch_reader("place", bbox)

    hex_breakdowns = defaultdict(lambda: {"kampus": 0, "sekolah": 0, "kantor": 0, "hotel": 0, "kuliner": 0})
    category_totals = {"kampus": 0, "sekolah": 0, "kantor": 0, "hotel": 0, "kuliner": 0}
    total_places = 0
    matched_triggers = 0

    for batch in reader:
        total_places += len(batch)
        basics = batch.column("basic_category").to_pylist()
        taxs = batch.column("taxonomy").to_pylist()
        bbox_col = batch.column("bbox")
        xmins = bbox_col.field("xmin").to_numpy()
        xmaxs = bbox_col.field("xmax").to_numpy()
        ymins = bbox_col.field("ymin").to_numpy()
        ymaxs = bbox_col.field("ymax").to_numpy()

        lons = (xmins + xmaxs) / 2.0
        lats = (ymins + ymaxs) / 2.0

        for b_cat, tax, lat, lon in zip(basics, taxs, lats, lons):
            cat = categorize_poi(b_cat, tax)
            if cat:
                h = h3.latlng_to_cell(lat, lon, H3_RESOLUTION)
                hex_breakdowns[h][cat] += 1
                category_totals[cat] += 1
                matched_triggers += 1

    print(f"Streaming complete: {matched_triggers:,} triggers identified out of {total_places:,} places in {time.time() - start_time:.1f}s.")

    # Build results for each hexagon
    results = []
    for h_idx in df_base["h3_index"]:
        breakdown = hex_breakdowns.get(h_idx, {"kampus": 0, "sekolah": 0, "kantor": 0, "hotel": 0, "kuliner": 0})
        t_count = sum(breakdown.values())
        results.append({
            "h3_index": h_idx,
            "trigger_count": t_count,
            "trigger_breakdown": json.dumps(breakdown),
        })

    df_result = pd.DataFrame(results)
    output_parquet = DATA_DIR / "hex_triggers.parquet"
    df_result.to_parquet(output_parquet)

    print("\n--- Summary 04_triggers ---")
    print(f"Category counts across Bali:")
    for cat, count in category_totals.items():
        print(f"  - {cat.capitalize()}: {count:,}")
    print(f"Total POI triggers: {matched_triggers:,}")
    print(f"Hexagons with >= 1 trigger: {(df_result['trigger_count'] > 0).sum():,} / {len(df_result):,}")
    print(f"Max triggers in a single hex: {df_result['trigger_count'].max():,}")
    print(f"Saved: {output_parquet}")
    print("---------------------------\n")

if __name__ == "__main__":
    extract_triggers()
