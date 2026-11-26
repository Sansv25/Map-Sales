"""
06_build_hex.py
Merge all data layers:
1. Boundaries (geoBoundaries)
2. Buildings (Overture Maps)
3. Population (WorldPop 100m)
4. Triggers POI (Overture)
5. Ookla Speedtest Open Data
6. Infrastructure (Overture: PLN Power Assets & Cell Towers)
7. BPS Bali Economic Data (pipeline/static/bps_spending.csv)

Computes log1p scaled counts (c_building, c_population, c_trigger, c_pln),
noise-filtered Ookla c_internet_gap (MIN_OOKLA_TESTS + split fixed/mobile),
and marks excluded (<10 buildings).
Saves: data/hex_final.parquet, data/hex_final.geojson, data-fallback/bali_hexes.compact.json
"""

import time
import json
from datetime import datetime, timezone
from pathlib import Path
import numpy as np
import pandas as pd
import geopandas as gpd

from config import (
    DATA_DIR,
    REPO_ROOT,
    MIN_BUILDING_THRESHOLD,
    MIN_OOKLA_TESTS,
    DEFAULT_WEIGHTS,
    OOKLA_MISSING_INTERNET_GAP,
)


def load_bps_spending() -> dict[str, int]:
    csv_path = Path(__file__).resolve().parent / "static" / "bps_spending.csv"
    if not csv_path.exists():
        raise FileNotFoundError(f"Missing BPS spending CSV: {csv_path}")
    df_bps = pd.read_csv(csv_path)
    return {
        str(row["kabupaten"]): int(row["pengeluaran_per_kapita_sebulan"])
        for _, row in df_bps.iterrows()
    }


def compute_percentile_rank(series: pd.Series) -> pd.Series:
    """Compute percentile rank [0.0, 1.0] using pandas rank method='average'."""
    if len(series) <= 1:
        return pd.Series(0.5, index=series.index)
    ranks = series.rank(method="average", ascending=True)
    return (ranks - 1.0) / (len(ranks) - 1.0)


def log_scale(s: pd.Series, active: pd.Series, cap_q: float = 0.99) -> pd.Series:
    """log1p scaling over active hexes, capped at the cap_q quantile. Zero stays zero."""
    x = np.log1p(s.clip(lower=0).astype(float))
    if not bool(active.any()):
        return pd.Series(0.0, index=s.index)
    cap = float(x[active].quantile(cap_q))
    if not np.isfinite(cap) or cap <= 0:
        return pd.Series(0.0, index=s.index)
    return (x / cap).clip(0, 1)


def build_final_hexes(write_fallback: bool = True):
    print("=== 06_build_hex: Merging Layers and Computing v2 Component Scores ===")
    start_time = time.time()

    base_file = DATA_DIR / "bali_hex_base.parquet"
    bldg_file = DATA_DIR / "hex_buildings.parquet"
    pop_file = DATA_DIR / "hex_population.parquet"
    trig_file = DATA_DIR / "hex_triggers.parquet"
    ookla_file = DATA_DIR / "hex_ookla.parquet"
    infra_file = DATA_DIR / "hex_infrastructure.parquet"

    for f in [base_file, bldg_file, pop_file, trig_file, ookla_file, infra_file]:
        if not f.exists():
            raise FileNotFoundError(f"Missing required layer file: {f}")

    bps_spending_map = load_bps_spending()

    print("Loading datasets...")
    gdf_base = gpd.read_parquet(base_file)
    df_bldg = pd.read_parquet(bldg_file)
    df_pop = pd.read_parquet(pop_file)
    df_trig = pd.read_parquet(trig_file)
    df_ookla = pd.read_parquet(ookla_file)
    df_infra = pd.read_parquet(infra_file)

    ookla_cols = ["h3_index", "ookla_avg_down_kbps", "ookla_missing"]
    for extra in ("ookla_tests", "speed_source"):
        if extra in df_ookla.columns:
            ookla_cols.append(extra)

    print(f"Merging {len(gdf_base):,} hexagons across all 7 data sources...")
    df_merged = gdf_base.merge(df_bldg[["h3_index", "building_count"]], on="h3_index", how="left")
    df_merged = df_merged.merge(df_pop[["h3_index", "population"]], on="h3_index", how="left")
    df_merged = df_merged.merge(df_trig[["h3_index", "trigger_count", "trigger_breakdown"]], on="h3_index", how="left")
    df_merged = df_merged.merge(df_ookla[ookla_cols], on="h3_index", how="left")
    df_merged = df_merged.merge(df_infra[["h3_index", "pln_infra_count", "cell_tower_count"]], on="h3_index", how="left")

    # Clean fill defaults
    df_merged["building_count"] = df_merged["building_count"].fillna(0).astype(int)
    df_merged["population"] = df_merged["population"].fillna(0.0).round(1)
    df_merged["trigger_count"] = df_merged["trigger_count"].fillna(0).astype(int)
    df_merged["ookla_missing"] = df_merged["ookla_missing"].fillna(True).astype(bool)
    if "ookla_tests" not in df_merged.columns:
        df_merged["ookla_tests"] = 0
    df_merged["ookla_tests"] = df_merged["ookla_tests"].fillna(0).astype(int)
    if "speed_source" not in df_merged.columns:
        df_merged["speed_source"] = "missing"
    df_merged["speed_source"] = df_merged["speed_source"].fillna("missing")
    df_merged["pln_infra_count"] = df_merged["pln_infra_count"].fillna(0).astype(int)
    df_merged["cell_tower_count"] = df_merged["cell_tower_count"].fillna(0).astype(int)

    # 1. Minimum building threshold & active mask
    active = df_merged["building_count"] >= MIN_BUILDING_THRESHOLD
    df_merged["excluded"] = ~active

    # 2. log1p magnitude-preserving normalization for count layers (B1)
    df_merged["c_building"] = log_scale(df_merged["building_count"], active).round(4)
    df_merged["c_population"] = log_scale(df_merged["population"], active).round(4)
    df_merged["c_trigger"] = log_scale(df_merged["trigger_count"], active).round(4)

    # OSM PLN data can be sparse: 0 means unknown/neutral (0.5), >0 scales upward as bonus
    df_merged["c_pln"] = np.where(
        df_merged["pln_infra_count"] > 0,
        0.5 + 0.5 * log_scale(df_merged["pln_infra_count"], active),
        0.5,
    ).round(4)

    # 3. Ookla v2: enforce MIN_OOKLA_TESTS & separate fixed vs mobile (shrink=0.5) (B2)
    has_ookla = (
        ~df_merged["ookla_missing"]
        & df_merged["ookla_avg_down_kbps"].notna()
        & (df_merged["ookla_tests"] >= MIN_OOKLA_TESTS)
    )
    gap = pd.Series(OOKLA_MISSING_INTERNET_GAP, index=df_merged.index, dtype=float)
    for src, shrink in (("fixed", 1.0), ("mobile", 0.5)):
        m = has_ookla & (df_merged["speed_source"] == src)
        if m.any():
            g = 1.0 - compute_percentile_rank(df_merged.loc[m, "ookla_avg_down_kbps"])
            gap.loc[m] = 0.5 + (g - 0.5) * shrink
    df_merged["c_internet_gap"] = gap.round(4)
    df_merged.loc[~has_ookla, "ookla_missing"] = True
    df_merged.loc[~has_ookla, "ookla_avg_down_kbps"] = None

    # 4. BPS Bali economic spending from CSV (B3)
    df_merged["bps_spending"] = df_merged["kabupaten"].map(bps_spending_map).fillna(1300000).astype(int)
    df_merged["c_economy"] = compute_percentile_rank(df_merged["bps_spending"]).round(4)

    # Optional internal ICONNET coverage layer (stays local & Supabase-only, never in public fallback)
    cov_file = DATA_DIR / "hex_iconnet_coverage.parquet"
    if cov_file.exists():
        df_cov = pd.read_parquet(cov_file)
        df_merged = df_merged.merge(
            df_cov[["h3_index", "rfs_pct", "sitac_pct", "fat_count", "iconnet_status"]],
            on="h3_index",
            how="left",
        )
        df_merged["rfs_pct"] = df_merged["rfs_pct"].fillna(0.0).astype(float)
        df_merged["sitac_pct"] = df_merged["sitac_pct"].fillna(0.0).astype(float)
        df_merged["fat_count"] = df_merged["fat_count"].fillna(0).astype(int)
        df_merged["iconnet_status"] = df_merged["iconnet_status"].fillna("uncovered").astype(str)
    else:
        df_merged["rfs_pct"] = 0.0
        df_merged["sitac_pct"] = 0.0
        df_merged["fat_count"] = 0
        df_merged["iconnet_status"] = "uncovered"

    # 5. Baseline score using DEFAULT_WEIGHTS
    df_merged["score"] = np.where(
        df_merged["excluded"],
        0.0,
        (
            (df_merged["c_building"] * DEFAULT_WEIGHTS["building"])
            + (df_merged["c_population"] * DEFAULT_WEIGHTS["population"])
            + (df_merged["c_trigger"] * DEFAULT_WEIGHTS["trigger"])
            + (df_merged["c_internet_gap"] * DEFAULT_WEIGHTS["internet_gap"])
            + (df_merged["c_pln"] * DEFAULT_WEIGHTS["pln"])
            + (df_merged["c_economy"] * DEFAULT_WEIGHTS["economy"])
        )
        * 100.0,
    )
    df_merged["score"] = pd.Series(df_merged["score"], index=df_merged.index).round(1)

    output_parquet = DATA_DIR / "hex_final.parquet"
    df_merged.to_parquet(output_parquet)
    print(f"Saved final parquet: {output_parquet}")

    output_geojson = DATA_DIR / "hex_final.geojson"
    df_merged.to_file(output_geojson, driver="GeoJSON")
    print(f"Saved final GeoJSON: {output_geojson}")

    if write_fallback:
        fallback_dir = REPO_ROOT / "data-fallback"
        fallback_dir.mkdir(parents=True, exist_ok=True)
        compact_file = fallback_dir / "bali_hexes.compact.json"
        df_sorted = df_merged.sort_values("h3_index")
        compact_rows = []
        for _, row in df_sorted.iterrows():
            tb = row["trigger_breakdown"]
            if isinstance(tb, str):
                try:
                    tb = json.loads(tb)
                except Exception:
                    tb = {"kampus": 0, "sekolah": 0, "kantor": 0, "hotel": 0, "kuliner": 0}
            ookla_speed = float(row["ookla_avg_down_kbps"]) if pd.notna(row["ookla_avg_down_kbps"]) else None
            compact_rows.append([
                row["h3_index"],
                row["kabupaten"],
                row["kecamatan"],
                int(row["building_count"]),
                int(round(float(row["population"]))),
                int(row["trigger_count"]),
                tb,
                ookla_speed,
                bool(row["ookla_missing"]),
                float(row["c_building"]),
                float(row["c_population"]),
                float(row["c_trigger"]),
                float(row["c_internet_gap"]),
                float(row["c_pln"]),
                float(row["c_economy"]),
                int(row["pln_infra_count"]),
                int(row["bps_spending"]),
                bool(row["excluded"]),
            ])
        compact_payload = {
            "v": 1,
            "updated_at": datetime.now(timezone.utc).isoformat(),
            "rows": compact_rows,
        }
        compact_file.write_text(json.dumps(compact_payload, separators=(",", ":")), encoding="utf-8")
        print(f"Updated compact static fallback: {compact_file}")

    print(f"\nProcessing completed in {time.time() - start_time:.1f}s.")
    print("=================== STATISTIK SUMMARY PIPELINE ===================")
    print(f"Total Hexagons Bali: {len(df_merged):,}")
    print(f"Hexagons Aktif: {active.sum():,}")
    print(f"Hexagons Excluded (<{MIN_BUILDING_THRESHOLD} bgn): {(~active).sum():,}")
    print(f"Hexagons dengan Tiang/Aset PLN: {(df_merged['pln_infra_count'] > 0).sum():,}")
    print("------------------------------------------------------------------")
    for col in ["c_building", "c_population", "c_trigger", "c_internet_gap", "c_pln", "c_economy", "score"]:
        vals = df_merged.loc[active, col]
        print(f"  - {col:15}: Min {vals.min():.2f} | Med {vals.median():.2f} | Max {vals.max():.2f}")
    print("==================================================================")


if __name__ == "__main__":
    import argparse

    ap = argparse.ArgumentParser()
    ap.add_argument("--skip-fallback", action="store_true", help="Do not overwrite data-fallback JSON")
    args = ap.parse_args()
    build_final_hexes(write_fallback=not args.skip_fallback)
