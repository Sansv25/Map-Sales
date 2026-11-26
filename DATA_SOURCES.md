# Data Sources — Peta Peluang WiFi Bali

> Last verified: 2026-11-23

---

## 1. Overture Maps — Buildings

| Field | Detail |
|---|---|
| **Source** | Overture Maps Foundation — `buildings` theme |
| **URL** | https://docs.overturemaps.org/ |
| **Cloud storage** | `s3://overturemaps-us-west-2/release/<version>/theme=buildings/type=*/*` (AWS) |
| **License** | CDLA-Permissive-2.0 (commercial use OK, attribution required). Some features derived from OSM carry ODbL 1.0 (share-alike for the database, still commercial-OK). |
| **Format** | GeoParquet (cloud-native) |
| **Key columns** | `id`, `geometry` (Polygon/MultiPolygon), `class` (residential, commercial, etc.), `height`, `num_floors`, `names`, `sources` |
| **How to get Bali data** | Query with DuckDB using `bbox` filter: `bbox.xmin BETWEEN 114.4 AND 115.72 AND bbox.ymin BETWEEN -8.86 AND -8.0` |
| **Issues** | Large dataset globally; bbox filter via DuckDB is efficient. Release versions updated monthly — pin version in `config.py`. |

### Alternative: Microsoft Building Footprints

| Field | Detail |
|---|---|
| **Source** | Microsoft GlobalMLBuildingFootprints |
| **URL** | https://github.com/microsoft/GlobalMLBuildingFootprints |
| **License** | CDLA-Permissive-2.0 (commercial use OK) |
| **Format** | GeoJSON-L (compressed), also available as GeoParquet via Planetary Computer |
| **Key columns** | `geometry` (Polygon), `properties.type`, `properties.height` |
| **How to get Bali data** | Download Indonesia country file, filter by Bali bbox; or use Overture buildings (which incorporates MS footprints). |
| **Issues** | Very large country file. Overture is preferred since it merges MS + OSM footprints. |

---

## 2. WorldPop — Population Raster

| Field | Detail |
|---|---|
| **Source** | WorldPop — Unconstrained/Constrained population count |
| **URL** | https://www.worldpop.org/ |
| **STAC API** | `https://api.stac.worldpop.org/` (collection: `IDN`) |
| **HDX mirror** | https://data.humdata.org/ — search "Indonesia population WorldPop" |
| **License** | **CC-BY-4.0** (commercial use OK with attribution) |
| **Format** | GeoTIFF (`.tif`), EPSG:4326 |
| **Resolution** | 100 m (≈3 arc-seconds) — recommended; also 1 km available |
| **File naming** | `idn_pop_<year>_CN_100m_R<release>_v1.tif` (constrained, latest release) |
| **Key values** | Pixel value = estimated population count per grid cell |
| **How to get Bali data** | Download Indonesia-wide raster, clip to Bali bbox `(114.4, -8.86, 115.72, -8.0)` using `rasterio` or `rasterstats`. |
| **Issues** | Indonesia file is ~200–400 MB. Use `rasterstats.zonal_stats()` to aggregate to H3 hexagons. Latest year may lag 1–2 years. |

---

## 3. Overture Places + OSM — Trigger POIs

| Field | Detail |
|---|---|
| **Source** | Overture Maps Foundation — `places` theme + OpenStreetMap via Overpass/Geofabrik |
| **URL (Overture)** | `s3://overturemaps-us-west-2/release/<version>/theme=places/` |
| **URL (OSM)** | https://download.geofabrik.de/asia/indonesia.html (Bali extract) or Overpass Turbo |
| **License (Overture)** | CDLA-Permissive-2.0 / ODbL (varies by source, both commercial-OK) |
| **License (OSM)** | ODbL 1.0 (commercial-OK with share-alike on the database) |
| **Format** | GeoParquet (Overture), PBF/GeoJSON (OSM) |
| **Key columns (Overture)** | `id`, `geometry` (Point), `names`, `categories` (primary, alternate), `confidence`, `addresses` |
| **Categories to filter** | Kampus/universities, SMA/SMK/schools, offices, hotels, culinary/restaurants |
| **How to get Bali data** | Overture: DuckDB bbox filter. OSM: download `bali-latest.osm.pbf` from Geofabrik or use Overpass QL with `amenity`, `tourism`, `office`, `building` tags. |
| **Issues** | Category mapping between Overture and OSM needs manual alignment. Overture has better structured categories via its taxonomy. OSM has stronger local coverage for some amenity types. |

---

## 4. Ookla Open Data — Internet Speed Tiles

| Field | Detail |
|---|---|
| **Source** | Ookla Speedtest Open Data (Global Fixed and Mobile Network Performance Maps) |
| **URL** | https://github.com/teamookla/ookla-open-data |
| **Cloud storage** | `s3://ookla-open-data/parquet/performance/type={fixed|mobile}/year=<YYYY>/quarter=<Q>/` |
| **License** | ⚠️ **CC BY-NC-SA 4.0** (Attribution-NonCommercial-ShareAlike) |
| **Format** | Apache Parquet (with WKT geometry), also Shapefile |
| **Spatial resolution** | Zoom level 16 Web Mercator tiles (~610 m × 610 m at equator) |
| **Key columns** | `quadkey`, `avg_d_kbps` (download speed), `avg_u_kbps` (upload speed), `avg_lat_ms` (latency), `tests`, `devices`, `geometry` |
| **How to get Bali data** | Download quarterly Parquet, filter by quadkey prefix or spatial intersection with Bali bbox. |

### ⚠️ LICENSE WARNING — Commercial Use Issue (Dinonaktifkan Default)

**Status:** ⛔ **Dinonaktifkan secara default (`NEXT_PUBLIC_ENABLE_OOKLA=false`) sampai ada keputusan lisensi komersial.**

**Ookla Open Data is CC BY-NC-SA 4.0, which prohibits commercial use.** The PRD states this tool is for "tim sales internal" (internal sales team) — this constitutes commercial use. Using Ookla data in a commercial product requires a separate commercial license from Ookla.

**Options:**
1. **Contact Ookla** for a commercial/enterprise license for Speedtest Intelligence data.
2. **Keep Ookla disabled** (`NEXT_PUBLIC_ENABLE_OOKLA=false`) in the scoring model.
3. **Use as internal research/analysis only** — gray area for commercial sales tools.
4. **Find an alternative** commercial-friendly open-data source.

---

## 4b. OSRM — Road Route Geometry

| Field | Detail |
|---|---|
| **Source** | Open Source Routing Machine (OSRM) + OpenStreetMap road graph |
| **Default URL** | `https://router.project-osrm.org` (overridable via `OSRM_BASE_URL`) |
| **Usage Policy** | Demo server provides no SLA and can revoke heavy traffic; verify current policy at `routing.openstreetmap.de` before production launch. Self-host or use a commercial routing provider for production SLA. |
| **Required Attribution** | `Routing © OSRM · data © OpenStreetMap contributors (ODbL)` |

---

## 5. geoBoundaries — Administrative Boundaries

| Field | Detail |
|---|---|
| **Source** | geoBoundaries (William & Mary geoLab) |
| **URL** | https://www.geoboundaries.org/ |
| **API** | `https://www.geoboundaries.org/api/current/gbOpen/IDN/ADM2/` (kabupaten) |
| | `https://www.geoboundaries.org/api/current/gbOpen/IDN/ADM3/` (kecamatan) |
| **License** | **CC-BY-4.0** (commercial use OK with attribution) |
| **Format** | GeoJSON, Shapefile, GeoPackage |
| **Key columns** | `shapeName` (area name), `shapeISO`, `shapeID`, `shapeGroup`, `shapeType`, `geometry` |
| **ADM levels** | ADM0 (country), ADM1 (province), ADM2 (kabupaten/kota), ADM3 (kecamatan) — ADM4 (desa) availability varies |
| **How to get Bali data** | Download ADM2 and ADM3 for Indonesia, filter features where province = "Bali" using spatial join or attribute filter. |
| **Issues** | ADM3 (kecamatan) availability should be verified — may not have full coverage for all provinces. ADM4 (desa) is unlikely to be available. No GADM usage (non-commercial license). |

---

## 6. OSM + Overture Places — Kos / Boarding Houses (Supplementary)

| Field | Detail |
|---|---|
| **Source** | OpenStreetMap + Overture Places |
| **URL (OSM)** | https://download.geofabrik.de/asia/indonesia.html or Overpass Turbo |
| **URL (Overture)** | `s3://overturemaps-us-west-2/release/<version>/theme=places/` |
| **License** | ODbL 1.0 (OSM) / CDLA-Permissive-2.0 (Overture) — both commercial-OK |
| **Format** | PBF (OSM) / GeoParquet (Overture) |
| **OSM tags to query** | `building=dormitory`, `tourism=guest_house`, `name~"[Kk]os"`, `name~"[Bb]oarding"` |
| **How to get Bali data** | OSM: Overpass query with Bali bbox and relevant tags. Overture: DuckDB query with category filter. |
| **Issues** | Coverage for kos in Bali is likely **very incomplete** in OSM. PRD notes this is supplementary only. **No scraping** of Mamikos, OLX, or Google Maps — explicitly prohibited. |

---

## Sources NOT Used (and Why)

| Source | Reason |
|---|---|
| **GADM** | Non-commercial license — cannot use for internal sales tool |
| **Google Earth Engine** | Free tier is non-commercial only |
| **Google Maps / Mamikos / OLX** | Scraping prohibited by ToS and by PRD |

---

## License Summary

| Source | License | Commercial OK? |
|---|---|---|
| Overture Maps (buildings + places) | CDLA-Permissive-2.0 / ODbL | ✅ Yes |
| Microsoft Building Footprints | CDLA-Permissive-2.0 | ✅ Yes |
| WorldPop | CC-BY-4.0 | ✅ Yes |
| OpenStreetMap | ODbL 1.0 | ✅ Yes (share-alike on DB) |
| geoBoundaries | CC-BY-4.0 | ✅ Yes |
| Ookla Open Data | CC BY-NC-SA 4.0 | ⚠️ **NO — dinonaktifkan sampai keputusan lisensi** |
| OSRM (Demo Server) | ODbL (data) / Demo Policy | ⚠️ **Verifikasi syarat `routing.openstreetmap.de` / self-host untuk produksi** |

---

## Required Attributions (for UI footer)

All of the following must appear in the application footer:
- © OpenStreetMap contributors (ODbL)
- Overture Maps Foundation (CDLA-Permissive-2.0)
- WorldPop, University of Southampton (CC-BY-4.0)
- geoBoundaries, William & Mary geoLab (CC-BY-4.0)
- Ookla Speedtest® (if used — CC BY-NC-SA 4.0, pending license decision)
- Map tiles: OpenFreeMap / OpenStreetMap
