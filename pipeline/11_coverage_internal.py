"""
pipeline/11_coverage_internal.py
Aggregates internal ICONNET coverage KML/KMZ (RFS polygons, SITAC ISSUE polygons,
and FAT/Splitter points) onto Bali H3 resolution 8 hexagons cleanly without exposing
raw internal notes or splitter IDs into public git artifacts.

Saves: data/hex_iconnet_coverage.parquet
Updates: hex_scores (rfs_pct, sitac_pct, fat_count, iconnet_status) in Supabase.
"""

import argparse
import os
import re
import time
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Dict, List, Optional, Tuple
import requests
import pandas as pd
import geopandas as gpd
import shapely.geometry as sg
from shapely.ops import unary_union
import h3

from config import DATA_DIR, DATABASE_URL, H3_RESOLUTION


DEFAULT_KML_CANDIDATES = [
    DATA_DIR / "Coverage_ICONNET_RBNT.kml",
    DATA_DIR / "Coverage_ICONNET_RBNT.kmz",
]


def _parse_coords_text(text: Optional[str]) -> List[Tuple[float, float]]:
    pts: List[Tuple[float, float]] = []
    for tok in (text or "").strip().split():
        vals = tok.split(",")
        if len(vals) >= 2:
            try:
                pts.append((float(vals[0]), float(vals[1])))
            except ValueError:
                continue
    return pts


def _read_kml_bytes(path: Path) -> bytes:
    if path.suffix.lower() == ".kmz":
        with zipfile.ZipFile(path, "r") as zf:
            kml_files = [n for n in zf.namelist() if n.lower().endswith(".kml")]
            if not kml_files:
                raise FileNotFoundError(f"No .kml file inside KMZ archive: {path}")
            return zf.read(kml_files[0])
    return path.read_bytes()


def parse_kml_layers(kml_bytes: bytes) -> Tuple[gpd.GeoDataFrame, gpd.GeoDataFrame, pd.DataFrame]:
    """Extract RFS polygons, SITAC polygons, and FAT point coordinates from KML bytes."""
    root = ET.fromstring(kml_bytes)
    ns_m = re.match(r"\{([^}]+)\}", root.tag)
    ns_uri = ns_m.group(1) if ns_m else ""

    def tag(name: str) -> str:
        return f"{{{ns_uri}}}{name}" if ns_uri else name

    rfs_geoms: List[sg.base.BaseGeometry] = []
    sitac_geoms: List[sg.base.BaseGeometry] = []
    fat_rows: List[Dict[str, object]] = []

    folders = root.findall(f".//{tag('Folder')}")
    for folder in folders:
        fn = folder.find(tag("name"))
        fname = fn.text.strip().upper() if fn is not None and fn.text else ""
        is_rfs = "RFS" in fname
        is_sitac = "SITAC" in fname

        for pm in folder.findall(tag("Placemark")):
            if is_rfs or is_sitac:
                for poly_el in pm.findall(f".//{tag('Polygon')}"):
                    outer = poly_el.find(f".//{tag('outerBoundaryIs')}/{tag('LinearRing')}/{tag('coordinates')}")
                    if outer is None:
                        outer = poly_el.find(f".//{tag('coordinates')}")
                    if outer is not None and outer.text:
                        coords = _parse_coords_text(outer.text)
                        if len(coords) >= 3:
                            geom = sg.Polygon(coords)
                            if not geom.is_valid:
                                geom = geom.buffer(0)
                            if not geom.is_empty:
                                (sitac_geoms if is_sitac else rfs_geoms).append(geom)
            else:
                for pt_el in pm.findall(f".//{tag('Point')}/{tag('coordinates')}"):
                    coords = _parse_coords_text(pt_el.text)
                    if coords:
                        lon, lat = coords[0]
                        fat_rows.append({
                            "h3_index": h3.latlng_to_cell(lat, lon, H3_RESOLUTION),
                        })

    gdf_rfs = gpd.GeoDataFrame({"geometry": rfs_geoms}, crs="EPSG:4326") if rfs_geoms else gpd.GeoDataFrame({"geometry": []}, crs="EPSG:4326")
    gdf_sitac = gpd.GeoDataFrame({"geometry": sitac_geoms}, crs="EPSG:4326") if sitac_geoms else gpd.GeoDataFrame({"geometry": []}, crs="EPSG:4326")
    df_fat = pd.DataFrame(fat_rows) if fat_rows else pd.DataFrame(columns=["h3_index"])
    return gdf_rfs, gdf_sitac, df_fat


def classify_iconnet_status(rfs_pct: float, sitac_pct: float, fat_count: int) -> str:
    if sitac_pct >= 0.05:
        return "sitac_issue"
    if rfs_pct >= 0.05:
        return "rfs"
    if fat_count > 0:
        return "fat_only"
    return "uncovered"


def compute_hex_coverage(
    gdf_hex: gpd.GeoDataFrame,
    gdf_rfs: gpd.GeoDataFrame,
    gdf_sitac: gpd.GeoDataFrame,
    df_fat: pd.DataFrame,
) -> pd.DataFrame:
    """Compute per-hexagon RFS area fraction, SITAC area fraction, FAT count, and status."""
    # UTM Zone 50S (EPSG:32750) gives accurate metric polygon area across Bali
    hex_m = gdf_hex[["h3_index", "geometry"]].to_crs("EPSG:32750")
    hex_area = hex_m.geometry.area.clip(lower=1.0)

    if len(gdf_rfs) > 0:
        rfs_union = unary_union(gdf_rfs.to_crs("EPSG:32750").geometry)
        rfs_pct = (hex_m.geometry.intersection(rfs_union).area / hex_area).clip(0.0, 1.0).round(3)
    else:
        rfs_pct = pd.Series(0.0, index=hex_m.index)

    if len(gdf_sitac) > 0:
        sitac_union = unary_union(gdf_sitac.to_crs("EPSG:32750").geometry)
        sitac_pct = (hex_m.geometry.intersection(sitac_union).area / hex_area).clip(0.0, 1.0).round(3)
    else:
        sitac_pct = pd.Series(0.0, index=hex_m.index)

    fat_counts = df_fat["h3_index"].value_counts().to_dict() if len(df_fat) > 0 else {}
    fat_series = hex_m["h3_index"].map(fat_counts).fillna(0).astype(int)

    statuses = [
        classify_iconnet_status(float(r), float(s), int(fc))
        for r, s, fc in zip(rfs_pct, sitac_pct, fat_series)
    ]

    return pd.DataFrame({
        "h3_index": hex_m["h3_index"].values,
        "rfs_pct": rfs_pct.values,
        "sitac_pct": sitac_pct.values,
        "fat_count": fat_series.values,
        "iconnet_status": statuses,
    })


def resolve_input_file(explicit_path: Optional[str]) -> Path:
    if explicit_path:
        p = Path(explicit_path)
        if not p.exists():
            raise FileNotFoundError(f"Coverage KML/KMZ not found: {p}")
        return p
    for cand in DEFAULT_KML_CANDIDATES:
        if cand.exists():
            return cand
    raise FileNotFoundError(f"No KML/KMZ found in {DEFAULT_KML_CANDIDATES}")


def main(input_path: Optional[str] = None, skip_db: bool = False):
    print("=== 11_coverage_internal: Integrating Internal ICONNET RFS/SITAC/FAT Data ===")
    start_time = time.time()

    src = resolve_input_file(input_path)
    base_file = DATA_DIR / "bali_hex_base.parquet"
    if not base_file.exists():
        raise FileNotFoundError(f"Base hexagons not found: {base_file}")

    print(f"Reading coverage file: {src.name} ({src.stat().st_size:,} bytes)...")
    kml_bytes = _read_kml_bytes(src)
    gdf_rfs, gdf_sitac, df_fat = parse_kml_layers(kml_bytes)
    print(f"Parsed layers -> RFS polygons: {len(gdf_rfs):,} | SITAC polygons: {len(gdf_sitac):,} | FAT points: {len(df_fat):,}")

    gdf_base = gpd.read_parquet(base_file)
    df_cov = compute_hex_coverage(gdf_base, gdf_rfs, gdf_sitac, df_fat)

    out_parquet = DATA_DIR / "hex_iconnet_coverage.parquet"
    df_cov.to_parquet(out_parquet, index=False)
    print(f"Saved coverage parquet: {out_parquet}")
    print("Status breakdown across 8,700 Bali hexagons:")
    print(df_cov["iconnet_status"].value_counts().to_string())

    if not skip_db:
        if not DATABASE_URL:
            raise RuntimeError("DATABASE_URL_ADMIN or DATABASE_URL must be configured")
        import psycopg2
        from psycopg2.extras import execute_values

        print("Updating Supabase hex_scores coverage columns...")
        conn = psycopg2.connect(DATABASE_URL)
        conn.autocommit = False
        cur = conn.cursor()

        tuples = [
            (
                str(r["h3_index"]),
                float(r["rfs_pct"]),
                float(r["sitac_pct"]),
                int(r["fat_count"]),
                str(r["iconnet_status"]),
            )
            for _, r in df_cov.iterrows()
        ]
        update_sql = """
        UPDATE public.hex_scores AS h
        SET
            rfs_pct = v.rfs_pct,
            sitac_pct = v.sitac_pct,
            fat_count = v.fat_count,
            iconnet_status = v.iconnet_status,
            updated_at = now()
        FROM (VALUES %s) AS v(h3_index, rfs_pct, sitac_pct, fat_count, iconnet_status)
        WHERE h.h3_index = v.h3_index;
        """
        execute_values(cur, update_sql, tuples, template="(%s, %s, %s, %s, %s)", page_size=1000)
        conn.commit()

        cur.execute("SELECT iconnet_status, count(*) FROM public.hex_scores GROUP BY iconnet_status ORDER BY count(*) DESC;")
        print("Verified Supabase hex_scores coverage status counts:", cur.fetchall())
        cur.close()
        conn.close()

        reval_url = os.getenv("APP_REVALIDATE_URL")
        reval_secret = os.getenv("REVALIDATE_SECRET")
        if reval_url and reval_secret:
            try:
                resp = requests.post(reval_url, headers={"x-revalidate-secret": reval_secret}, timeout=15)
                print(f"Triggered cache revalidation ({reval_url}) -> HTTP {resp.status_code}")
            except Exception as err:
                print(f"Warning: failed to trigger revalidation: {err}")

    print(f"Completed in {time.time() - start_time:.1f}s.")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--kml", help="Path to internal ICONNET .kml or .kmz file")
    ap.add_argument("--skip-db", action="store_true", help="Write local parquet only without updating Supabase")
    args = ap.parse_args()
    main(input_path=args.kml, skip_db=args.skip_db)
