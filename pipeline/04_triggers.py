"""
04_triggers.py
Extract and categorize named POI triggers (kampus, sekolah, kantor, hotel, kuliner)
from Overture Maps Places theme across Bali using shared overture_utils.iter_places.
Computes trigger_count and trigger_breakdown JSON per H3 hexagon matching poi_places 1:1.
Saves: data/hex_triggers.parquet
"""

import re
import time
import json
from collections import defaultdict
from typing import Any, Optional
import pandas as pd
import h3

from config import DATA_DIR, BALI_BBOX_TUPLE, H3_RESOLUTION
from overture_utils import iter_places

# Explicit exclusion patterns so banks, ATMs, bimbel/specialty courses, and community halls
# do not inflate formal B2B offices or formal schools (B9).
_EXCLUDED_EDU_RE = re.compile(
    r"\b(tutoring|driving|cooking|language|music|art|dance|swimming|martial|sports|specialty|coaching|library|day care|preschool)\b"
)
_EXCLUDED_FIN_RE = re.compile(
    r"\b(atm|bank|credit union|money transfer|financial service)\b"
)
_EXCLUDED_OFFICE_NOISE_RE = re.compile(
    r"\b(doctors office|community center|social or community|military site|police station|political party)\b"
)
_HOTEL_EXCL_RE = re.compile(r"\b(hotel supply service|hotel bar)\b")

_KAMPUS_RE = re.compile(
    r"\b(university|college|higher education|kampus|campus building|medical school)\b"
)
_SEKOLAH_RE = re.compile(
    r"\b(elementary school|middle school|high school|public school|private school|religious school|vocational and technical school|school)\b"
)
_KANTOR_RE = re.compile(
    r"\b(government office|corporate or business office|corporate office|business office|coworking|coworking space|administrative office|post office|law firm|attorney|notary|accountant|accounting|advertising agency|marketing agency|software development|telecommunications company|insurance agency|business consulting|it service and computer repair|architectural designer|architect|property management|travel company)\b"
)
_HOTEL_RE = re.compile(
    r"\b(hotel|resort|lodging|private lodging|holiday rental home|villa|guest house|hostel|bed and breakfast|inn|cottage|lodge|motel|service apartment|campground)\b"
)
_KULINER_RE = re.compile(
    r"\b(restaurant|cafe|food and drink|bar|coffee shop|coffee|bakery|fast food|diner|food truck)\b"
)


def _normalize_term(value: Optional[str]) -> str:
    if not isinstance(value, str):
        return ""
    return re.sub(r"[_\-]+", " ", value.lower()).strip()


def categorize_poi(basic_cat: Optional[str], taxonomy: Optional[dict[str, Any]]) -> Optional[str]:
    """Categorize a POI into one of 5 trigger groups using primary/basic Overture taxonomy."""
    primary = _normalize_term(taxonomy.get("primary") if isinstance(taxonomy, dict) else None)
    basic = _normalize_term(basic_cat)
    target = primary or basic

    if not target and isinstance(taxonomy, dict):
        hierarchy = taxonomy.get("hierarchy") or []
        if isinstance(hierarchy, list) and hierarchy:
            target = _normalize_term(hierarchy[-1])

    if not target:
        return None

    # 1. Kampus / Higher Education
    if _KAMPUS_RE.search(target):
        return "kampus"

    # 2. Sekolah (exclude tutoring/bimbel/specialty courses and generic 'education')
    if not _EXCLUDED_EDU_RE.search(target) and _SEKOLAH_RE.search(target):
        return "sekolah"

    # 3. Kantor / B2B & Government Offices (exclude banks, ATMs, clinics, banjar/community halls)
    if (
        not (_EXCLUDED_FIN_RE.search(target) or _EXCLUDED_OFFICE_NOISE_RE.search(target))
        and _KANTOR_RE.search(target)
    ):
        return "kantor"

    # 4. Hotel / Lodging & Villas
    if not _HOTEL_EXCL_RE.search(target) and _HOTEL_RE.search(target):
        return "hotel"

    # 5. Kuliner / Food & Drink
    if _KULINER_RE.search(target):
        return "kuliner"

    return None


def extract_triggers():
    import overturemaps

    print("=== 04_triggers: Extracting Named POI Triggers from Overture Places ===")
    start_time = time.time()

    base_hex_file = DATA_DIR / "bali_hex_base.parquet"
    if not base_hex_file.exists():
        raise FileNotFoundError(f"Base hexagons not found: {base_hex_file}. Run 01_boundaries.py first.")

    df_base = pd.read_parquet(base_hex_file)
    base_hex_set = set(df_base["h3_index"])
    print(f"Loaded {len(df_base):,} base Bali hexagons.")

    bbox = BALI_BBOX_TUPLE
    print(f"Streaming places within bbox: {bbox}...")
    reader = overturemaps.record_batch_reader("place", bbox)

    hex_breakdowns = defaultdict(lambda: {"kampus": 0, "sekolah": 0, "kantor": 0, "hotel": 0, "kuliner": 0})
    category_totals = {"kampus": 0, "sekolah": 0, "kantor": 0, "hotel": 0, "kuliner": 0}
    seen_ids = set()
    total_streamed = 0
    matched_triggers = 0

    for batch in reader:
        total_streamed += len(batch)
        for place in iter_places(batch):
            name = place["name"]
            if not name or len(name) <= 1:
                continue

            cat = categorize_poi(place["basic_category"], place["taxonomy"])
            if not cat:
                continue

            h = h3.latlng_to_cell(place["lat"], place["lon"], H3_RESOLUTION)
            if h not in base_hex_set:
                continue

            pid = place["id"]
            if pid in seen_ids:
                continue
            seen_ids.add(pid)

            hex_breakdowns[h][cat] += 1
            category_totals[cat] += 1
            matched_triggers += 1

    print(
        f"Streaming complete: {matched_triggers:,} valid named triggers inside Bali hexes "
        f"(streamed {total_streamed:,} bbox rows) in {time.time() - start_time:.1f}s."
    )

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
    df_result.to_parquet(output_parquet, index=False)

    print("\n--- Summary 04_triggers ---")
    print("Category counts across Bali:")
    for cat, count in category_totals.items():
        print(f"  - {cat.capitalize()}: {count:,}")
    print(f"Total POI triggers: {matched_triggers:,}")
    print(f"Hexagons with >= 1 trigger: {(df_result['trigger_count'] > 0).sum():,} / {len(df_result):,}")
    print(f"Max triggers in a single hex: {df_result['trigger_count'].max():,}")
    print(f"Saved: {output_parquet}")
    print("---------------------------\n")


if __name__ == "__main__":
    extract_triggers()
