"""
01_boundaries.py
Fetch administrative boundaries for Bali (kabupaten ADM2, kecamatan ADM3)
from geoBoundaries (CC-BY-4.0), generate H3 res 8 hexagon grid for Bali,
and perform spatial join to assign kabupaten and kecamatan to each hexagon.
"""

import os
import json
from pathlib import Path
import requests
import geopandas as gpd
import shapely.geometry
from shapely.ops import unary_union
import h3

from config import DATA_DIR, H3_RESOLUTION

BOUNDARIES_DIR = DATA_DIR / "boundaries"
BOUNDARIES_DIR.mkdir(parents=True, exist_ok=True)

ADM2_URL = "https://github.com/wmgeolab/geoBoundaries/raw/9469f09/releaseData/gbOpen/IDN/ADM2/geoBoundaries-IDN-ADM2_simplified.geojson"
ADM3_URL = "https://github.com/wmgeolab/geoBoundaries/raw/9469f09/releaseData/gbHumanitarian/IDN/ADM3/geoBoundaries-IDN-ADM3_simplified.geojson"

BALI_KABUPATEN = {
    "badung": "Kabupaten Badung",
    "bangli": "Kabupaten Bangli",
    "buleleng": "Kabupaten Buleleng",
    "gianyar": "Kabupaten Gianyar",
    "jembrana": "Kabupaten Jembrana",
    "karang asem": "Kabupaten Karangasem",
    "karangasem": "Kabupaten Karangasem",
    "klungkung": "Kabupaten Klungkung",
    "tabanan": "Kabupaten Tabanan",
    "kota denpasar": "Kota Denpasar",
    "denpasar": "Kota Denpasar",
}

def download_file(url: str, dest_path: Path):
    if dest_path.exists() and dest_path.stat().st_size > 0:
        print(f"File already exists: {dest_path.name}")
        return
    print(f"Downloading {url} to {dest_path.name}...")
    resp = requests.get(url, stream=True, timeout=60)
    resp.raise_for_status()
    with open(dest_path, "wb") as f:
        for chunk in resp.iter_content(chunk_size=65536):
            if chunk:
                f.write(chunk)
    print(f"Downloaded {dest_path.name} ({dest_path.stat().st_size / (1024*1024):.2f} MB)")

def process_boundaries():
    raw_adm2 = BOUNDARIES_DIR / "raw_adm2.geojson"
    raw_adm3 = BOUNDARIES_DIR / "raw_adm3.geojson"
    
    download_file(ADM2_URL, raw_adm2)
    download_file(ADM3_URL, raw_adm3)

    print("Filtering Bali ADM2 (Kabupaten / Kota)...")
    gdf_adm2_all = gpd.read_file(raw_adm2)
    
    # Identify Bali rows by name matching
    bali_adm2_mask = gdf_adm2_all["shapeName"].str.lower().apply(
        lambda name: any(k in name for k in BALI_KABUPATEN.keys())
    )
    gdf_bali_adm2 = gdf_adm2_all[bali_adm2_mask].copy()
    
    # Normalize kabupaten names
    def normalize_kab(name: str) -> str:
        name_lower = name.lower()
        for k, v in BALI_KABUPATEN.items():
            if k in name_lower:
                return v
        return name

    gdf_bali_adm2["kabupaten"] = gdf_bali_adm2["shapeName"].apply(normalize_kab)
    gdf_bali_adm2 = gdf_bali_adm2[["kabupaten", "geometry"]].reset_index(drop=True)
    
    print(f"Found {len(gdf_bali_adm2)} kabupaten/kota in Bali:")
    for kab in sorted(gdf_bali_adm2["kabupaten"].tolist()):
        print(f"  - {kab}")

    bali_adm2_file = BOUNDARIES_DIR / "bali_adm2.geojson"
    gdf_bali_adm2.to_file(bali_adm2_file, driver="GeoJSON")
    print(f"Saved: {bali_adm2_file}")

    # Build Bali land union geometry
    bali_union_geom = unary_union(gdf_bali_adm2.geometry)

    print("Filtering Bali ADM3 (Kecamatan)...")
    gdf_adm3_all = gpd.read_file(raw_adm3)
    
    # Spatial filter: kecamatan intersecting Bali land union
    gdf_bali_adm3 = gdf_adm3_all[gdf_adm3_all.geometry.intersects(bali_union_geom)].copy()
    gdf_bali_adm3 = gdf_bali_adm3[gdf_bali_adm3.geometry.centroid.within(bali_union_geom.buffer(0.01))].copy()
    
    # Spatial join to attach kabupaten to each kecamatan
    gdf_bali_adm3 = gpd.sjoin(
        gdf_bali_adm3[["shapeName", "geometry"]],
        gdf_bali_adm2[["kabupaten", "geometry"]],
        how="inner",
        predicate="intersects"
    )
    gdf_bali_adm3 = gdf_bali_adm3.rename(columns={"shapeName": "kecamatan"})
    gdf_bali_adm3 = gdf_bali_adm3[["kabupaten", "kecamatan", "geometry"]].drop_duplicates(subset=["kecamatan"]).reset_index(drop=True)
    
    print(f"Found {len(gdf_bali_adm3)} kecamatan in Bali.")
    bali_adm3_file = BOUNDARIES_DIR / "bali_adm3.geojson"
    gdf_bali_adm3.to_file(bali_adm3_file, driver="GeoJSON")
    print(f"Saved: {bali_adm3_file}")

    print(f"Generating H3 resolution {H3_RESOLUTION} hexagons for Bali land...")
    polys = list(bali_union_geom.geoms) if bali_union_geom.geom_type == "MultiPolygon" else [bali_union_geom]
    hex_indices = set()
    for p in polys:
        mapping = shapely.geometry.mapping(p)
        cells = h3.geo_to_cells(mapping, H3_RESOLUTION)
        hex_indices.update(cells)

    print(f"Generated {len(hex_indices)} H3 hexagons.")

    # Build GeoDataFrame of hexagons
    hex_features = []
    for h_idx in hex_indices:
        # cell_to_boundary returns tuple of (lat, lng) tuples
        boundary = h3.cell_to_boundary(h_idx)
        # Convert to (lng, lat) for GeoJSON/GIS
        polygon_coords = [(lng, lat) for lat, lng in boundary]
        # Close the loop
        polygon_coords.append(polygon_coords[0])
        hex_poly = shapely.geometry.Polygon(polygon_coords)
        centroid_lat, centroid_lng = h3.cell_to_latlng(h_idx)

        hex_features.append({
            "h3_index": h_idx,
            "center_lat": centroid_lat,
            "center_lng": centroid_lng,
            "geometry": hex_poly,
        })

    gdf_hexes = gpd.GeoDataFrame(hex_features, crs="EPSG:4326")

    print("Assigning kabupaten and kecamatan via spatial join...")
    # Use centroid for crisp spatial assignment
    gdf_hex_centroids = gdf_hexes.copy()
    gdf_hex_centroids["geometry"] = gdf_hex_centroids.geometry.centroid

    # Join with ADM2
    joined_adm2 = gpd.sjoin(gdf_hex_centroids, gdf_bali_adm2[["kabupaten", "geometry"]], how="left", predicate="within")
    gdf_hexes["kabupaten"] = joined_adm2["kabupaten"].values

    # Join with ADM3
    joined_adm3 = gpd.sjoin(gdf_hex_centroids, gdf_bali_adm3[["kecamatan", "geometry"]], how="left", predicate="within")
    gdf_hexes["kecamatan"] = joined_adm3["kecamatan"].values

    # Desa is left None as geoBoundaries does not include ADM4
    gdf_hexes["desa"] = None

    # Fill any border hexes with nearest polygon if unassigned (in projected CRS EPSG:3857)
    unassigned_kab = gdf_hexes["kabupaten"].isna()
    if unassigned_kab.any():
        print(f"Resolving {unassigned_kab.sum()} border hexagons to nearest kabupaten...")
        nearest_adm2 = gpd.sjoin_nearest(
            gdf_hex_centroids[unassigned_kab].to_crs("EPSG:3857"),
            gdf_bali_adm2[["kabupaten", "geometry"]].to_crs("EPSG:3857"),
            how="left"
        )
        gdf_hexes.loc[unassigned_kab, "kabupaten"] = nearest_adm2["kabupaten"].values

    unassigned_kec = gdf_hexes["kecamatan"].isna()
    if unassigned_kec.any():
        print(f"Resolving {unassigned_kec.sum()} border hexagons to nearest kecamatan...")
        nearest_adm3 = gpd.sjoin_nearest(
            gdf_hex_centroids[unassigned_kec].to_crs("EPSG:3857"),
            gdf_bali_adm3[["kecamatan", "geometry"]].to_crs("EPSG:3857"),
            how="left"
        )
        gdf_hexes.loc[unassigned_kec, "kecamatan"] = nearest_adm3["kecamatan"].values

    hex_base_parquet = DATA_DIR / "bali_hex_base.parquet"
    gdf_hexes.to_parquet(hex_base_parquet)
    print(f"Saved base hexagons: {hex_base_parquet} ({len(gdf_hexes)} rows)")

    hex_base_geojson = DATA_DIR / "bali_hex_base.geojson"
    gdf_hexes.to_file(hex_base_geojson, driver="GeoJSON")
    print(f"Saved base hexagons GeoJSON: {hex_base_geojson}")

    print("\n--- Summary 01_boundaries ---")
    print(f"Kabupaten count: {gdf_bali_adm2['kabupaten'].nunique()}")
    print(f"Kecamatan count: {gdf_bali_adm3['kecamatan'].nunique()}")
    print(f"Hexagons count: {len(gdf_hexes)}")
    print(f"Desa: Empty / not in geoBoundaries (as expected)")
    print("-----------------------------\n")

if __name__ == "__main__":
    process_boundaries()
