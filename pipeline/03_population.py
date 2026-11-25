"""
03_population.py
Aggregate WorldPop population raster (100m resolution, CC-BY-4.0)
to H3 resolution 8 hexagons across Bali.
Saves: data/hex_population.parquet
"""

import time
from pathlib import Path
import geopandas as gpd
import pandas as pd
from rasterstats import zonal_stats

from config import DATA_DIR

def aggregate_population():
    print("=== 03_population: Aggregating WorldPop Population Raster ===")
    start_time = time.time()

    base_hex_file = DATA_DIR / "bali_hex_base.parquet"
    if not base_hex_file.exists():
        raise FileNotFoundError(f"Base hexagons not found: {base_hex_file}. Run 01_boundaries.py first.")

    pop_tif = DATA_DIR / "population" / "bali_pop_100m.tif"
    if not pop_tif.exists():
        raise FileNotFoundError(f"Clipped Bali population raster not found at {pop_tif}.")

    print("Loading base hexagons...")
    gdf_hexes = gpd.read_parquet(base_hex_file)
    print(f"Loaded {len(gdf_hexes):,} hexagons.")

    print(f"Computing zonal population stats from {pop_tif.name}...")
    stats = zonal_stats(
        gdf_hexes.geometry,
        str(pop_tif),
        stats=["sum"],
        nodata=-99999.0
    )

    # Extract sum, fill None with 0
    pop_sums = [round(s.get("sum") or 0.0, 1) for s in stats]
    gdf_hexes["population"] = pop_sums

    output_parquet = DATA_DIR / "hex_population.parquet"
    df_result = gdf_hexes[["h3_index", "population"]].copy()
    df_result.to_parquet(output_parquet)

    print(f"Zonal stats completed in {time.time() - start_time:.1f}s.")
    print("\n--- Summary 03_population ---")
    print(f"Total aggregated population: {df_result['population'].sum():,.0f}")
    print(f"Hexagons with > 0 population: {(df_result['population'] > 0).sum():,} / {len(df_result):,}")
    print(f"Max population in a single hex: {df_result['population'].max():,.0f}")
    print(f"Median population (populated hexes): {df_result[df_result['population'] > 0]['population'].median():.0f}")
    print(f"Saved: {output_parquet}")
    print("------------------------------\n")

if __name__ == "__main__":
    aggregate_population()
