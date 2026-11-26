"""Unit tests for internal ICONNET KML parsing and H3 spatial coverage aggregation."""

import sys
import unittest
from pathlib import Path
import geopandas as gpd
import shapely.geometry as sg
import h3

PIPELINE_DIR = Path(__file__).resolve().parent
if str(PIPELINE_DIR) not in sys.path:
    sys.path.insert(0, str(PIPELINE_DIR))

import importlib
cov = importlib.import_module("11_coverage_internal")


SAMPLE_KML = b"""<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <Folder>
      <name>RFS</name>
      <Placemark>
        <name>RFS-TEST-DENPASAR</name>
        <Polygon>
          <outerBoundaryIs><LinearRing><coordinates>
            115.20,-8.66,0 115.23,-8.66,0 115.23,-8.63,0 115.20,-8.63,0 115.20,-8.66,0
          </coordinates></LinearRing></outerBoundaryIs>
        </Polygon>
      </Placemark>
    </Folder>
    <Folder>
      <name>SITAC ISSUE</name>
      <Placemark>
        <name>Perijinan Test</name>
        <Polygon>
          <outerBoundaryIs><LinearRing><coordinates>
            115.16,-8.68,0 115.18,-8.68,0 115.18,-8.66,0 115.16,-8.66,0 115.16,-8.68,0
          </coordinates></LinearRing></outerBoundaryIs>
        </Polygon>
      </Placemark>
    </Folder>
    <Folder>
      <name>Coverage FAT Points</name>
      <Placemark>
        <name>SPLT_TEST_01</name>
        <Point><coordinates>115.21445,-8.64095,0</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>SPLT_TEST_02</name>
        <Point><coordinates>115.21455,-8.64105,0</coordinates></Point>
      </Placemark>
    </Folder>
  </Document>
</kml>
"""


class TestCoverageInternal(unittest.TestCase):
    def test_status_classification_precedence(self):
        self.assertEqual(cov.classify_iconnet_status(0.8, 0.2, 5), "sitac_issue")
        self.assertEqual(cov.classify_iconnet_status(0.4, 0.01, 2), "rfs")
        self.assertEqual(cov.classify_iconnet_status(0.01, 0.0, 2), "fat_only")
        self.assertEqual(cov.classify_iconnet_status(0.0, 0.0, 0), "uncovered")

    def test_parse_and_spatial_join_bali_hex(self):
        gdf_rfs, gdf_sitac, df_fat = cov.parse_kml_layers(SAMPLE_KML)
        self.assertEqual(len(gdf_rfs), 1)
        self.assertEqual(len(gdf_sitac), 1)
        self.assertEqual(len(df_fat), 2)

        # Build 3 real Bali H3 hexagons: inside RFS, inside SITAC, and distant uncovered
        centers = [(-8.645, 115.215), (-8.67, 115.17), (-8.15, 115.10)]
        rows = []
        for lat, lon in centers:
            h_idx = h3.latlng_to_cell(lat, lon, 8)
            coords = [(lng, lt) for lt, lng in h3.cell_to_boundary(h_idx)]
            coords.append(coords[0])
            rows.append({"h3_index": h_idx, "geometry": sg.Polygon(coords)})
        gdf_hex = gpd.GeoDataFrame(rows, crs="EPSG:4326")

        res = cov.compute_hex_coverage(gdf_hex, gdf_rfs, gdf_sitac, df_fat)
        self.assertEqual(res.iloc[0]["iconnet_status"], "rfs")
        self.assertGreater(res.iloc[0]["rfs_pct"], 0.8)
        self.assertEqual(res.iloc[0]["fat_count"], 2)

        self.assertEqual(res.iloc[1]["iconnet_status"], "sitac_issue")
        self.assertGreater(res.iloc[1]["sitac_pct"], 0.5)

        self.assertEqual(res.iloc[2]["iconnet_status"], "uncovered")
        self.assertEqual(res.iloc[2]["fat_count"], 0)


if __name__ == "__main__":
    unittest.main()
