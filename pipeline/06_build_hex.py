"""
06_build_hex.py
Merge all data layers:
1. Boundaries (geoBoundaries)
2. Buildings (Overture Maps)
3. Population (WorldPop 100m)
4. Triggers POI (Overture & OSM)
5. Ookla Speedtest Open Data
6. Infrastructure (Overture: PLN Power Assets & Cell Towers)
7. BPS Bali Economic Data (Badan Pusat Statistik Provinsi Bali 2024)

Computes percentile ranks (c_*), marks excluded (<10 bgn), computes baseline score.
Saves: data/hex_final.parquet, data/hex_final.geojson
"""

import time
import json
from pathlib import Path
import pandas as pd
import geopandas as gpd

from config import DATA_DIR, MIN_BUILDING_THRESHOLD, DEFAULT_WEIGHTS, OOKLA_MISSING_INTERNET_GAP

# Official BPS Bali 2024: Rata-rata Pengeluaran Konsumsi per Kapita Sebulan (Rupiah)
BPS_BALI_SPENDING = {
    "Kabupaten Badung": 2458000,
    "Kota Denpasar": 2285000,
    "Kabupaten Gianyar": 1625000,
    "Kabupaten Tabanan": 1485000,
    "Kabupaten Klungkung": 1345000,
    "Kabupaten Jembrana": 1285000,
    "Kabupaten Buleleng": 1255000,
    "Kabupaten Bangli": 1195000,
    "Kabupaten Karangasem": 1055000,
}

def compute_percentile_rank(series: pd.Series) -> pd.Series:
    """Compute percentile rank [0.0, 1.0] using pandas rank method='average'."""
    if len(series) <= 1:
        return pd.Series(0.5, index=series.index)
    ranks = series.rank(method="average", ascending=True)
    return (ranks - 1.0) / (len(ranks) - 1.0)

def build_final_hexes():
    print("=== 06_build_hex: Merging Layers and Computing Component Percentiles ===")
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

    print("Loading datasets...")
    gdf_base = gpd.read_parquet(base_file)
    df_bldg = pd.read_parquet(bldg_file)
    df_pop = pd.read_parquet(pop_file)
    df_trig = pd.read_parquet(trig_file)
    df_ookla = pd.read_parquet(ookla_file)
    df_infra = pd.read_parquet(infra_file)

    print(f"Merging {len(gdf_base):,} hexagons across all 7 open data sources...")
    df_merged = gdf_base.merge(df_bldg[["h3_index", "building_count"]], on="h3_index", how="left")
    df_merged = df_merged.merge(df_pop[["h3_index", "population"]], on="h3_index", how="left")
    df_merged = df_merged.merge(df_trig[["h3_index", "trigger_count", "trigger_breakdown"]], on="h3_index", how="left")
    df_merged = df_merged.merge(df_ookla[["h3_index", "ookla_avg_down_kbps", "ookla_missing"]], on="h3_index", how="left")
    df_merged = df_merged.merge(df_infra[["h3_index", "pln_infra_count", "cell_tower_count"]], on="h3_index", how="left")

    # Clean fill defaults
    df_merged["building_count"] = df_merged["building_count"].fillna(0).astype(int)
    df_merged["population"] = df_merged["population"].fillna(0.0).round(1)
    df_merged["trigger_count"] = df_merged["trigger_count"].fillna(0).astype(int)
    df_merged["ookla_missing"] = df_merged["ookla_missing"].fillna(True).astype(bool)
    df_merged["pln_infra_count"] = df_merged["pln_infra_count"].fillna(0).astype(int)
    df_merged["cell_tower_count"] = df_merged["cell_tower_count"].fillna(0).astype(int)

    # 1. Percentile Rank for Building
    df_merged["c_building"] = compute_percentile_rank(df_merged["building_count"]).round(4)

    # 2. Percentile Rank for Population
    df_merged["c_population"] = compute_percentile_rank(df_merged["population"]).round(4)

    # 3. Percentile Rank for Trigger POI
    df_merged["c_trigger"] = compute_percentile_rank(df_merged["trigger_count"]).round(4)

    # 4. Percentile Rank for Internet Gap (Ookla)
    has_ookla = ~df_merged["ookla_missing"] & df_merged["ookla_avg_down_kbps"].notna()
    ookla_speeds = df_merged.loc[has_ookla, "ookla_avg_down_kbps"]
    speed_ranks = compute_percentile_rank(ookla_speeds)
    internet_gaps = (1.0 - speed_ranks).round(4)
    df_merged["c_internet_gap"] = OOKLA_MISSING_INTERNET_GAP
    df_merged.loc[has_ookla, "c_internet_gap"] = internet_gaps

    # 5. Percentile Rank for PLN Power Infrastructure
    # Higher PLN asset count = better feasibility for fiber rollout on PLN poles
    df_merged["c_pln"] = compute_percentile_rank(df_merged["pln_infra_count"]).round(4)

    # 6. BPS Bali Economic Spending & Percentile Rank
    df_merged["bps_spending"] = df_merged["kabupaten"].map(BPS_BALI_SPENDING).fillna(1300000).astype(int)
    df_merged["c_economy"] = compute_percentile_rank(df_merged["bps_spending"]).round(4)

    # 7. Minimum building threshold (mark excluded)
    df_merged["excluded"] = df_merged["building_count"] < MIN_BUILDING_THRESHOLD

    # 8. Baseline Score Calculation (client recalculates on slider changes)
    # Uses DEFAULT_WEIGHTS from config.py for consistency with frontend
    df_merged["score"] = (
        (df_merged["c_building"] * DEFAULT_WEIGHTS["building"]) +
        (df_merged["c_population"] * DEFAULT_WEIGHTS["population"]) +
        (df_merged["c_trigger"] * DEFAULT_WEIGHTS["trigger"]) +
        (df_merged["c_internet_gap"] * DEFAULT_WEIGHTS["internet_gap"]) +
        (df_merged["c_pln"] * DEFAULT_WEIGHTS["pln"]) +
        (df_merged["c_economy"] * DEFAULT_WEIGHTS["economy"])
    ) * 100.0
    df_merged["score"] = df_merged["score"].round(1)

    # Save to parquet
    output_parquet = DATA_DIR / "hex_final.parquet"
    df_merged.to_parquet(output_parquet)
    print(f"Saved final parquet: {output_parquet}")

    # Save GeoJSON for local static caching
    output_geojson = DATA_DIR / "hex_final.geojson"
    df_merged.to_file(output_geojson, driver="GeoJSON")
    print(f"Saved final GeoJSON: {output_geojson}")

    # Copy to public/data/bali_hexes.geojson for offline web fallback
    public_geojson = Path("public/data/bali_hexes.geojson")
    public_geojson.parent.mkdir(parents=True, exist_ok=True)
    df_merged.to_file(public_geojson, driver="GeoJSON")
    print(f"Updated public fallback: {public_geojson}")

    print(f"\nProcessing completed in {time.time() - start_time:.1f}s.")
    print("=================== STATISTIK SUMMARY PIPELINE ===================")
    print(f"Total Hexagons Bali: {len(df_merged):,}")
    print(f"Hexagons Aktif: {(~df_merged['excluded']).sum():,}")
    print(f"Hexagons Excluded (<{MIN_BUILDING_THRESHOLD} bgn): {df_merged['excluded'].sum():,}")
    print(f"Hexagons dengan Tiang/Aset PLN: {(df_merged['pln_infra_count'] > 0).sum():,}")
    print("------------------------------------------------------------------")
    for col in ["c_building", "c_population", "c_trigger", "c_internet_gap", "c_pln", "c_economy", "score"]:
        vals = df_merged[col]
        print(f"  - {col:15}: Min {vals.min():.2f} | Med {vals.median():.2f} | Max {vals.max():.2f}")
    print("==================================================================")

if __name__ == "__main__":
    build_final_hexes()
