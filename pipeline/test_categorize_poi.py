"""Unit tests for refined Overture POI categorization and iter_places filters (works with unittest or pytest)."""

import importlib
import sys
import unittest
from pathlib import Path
import pyarrow as pa

PIPELINE_DIR = Path(__file__).resolve().parent
if str(PIPELINE_DIR) not in sys.path:
    sys.path.insert(0, str(PIPELINE_DIR))

trig = importlib.import_module("04_triggers")
from overture_utils import iter_places


class TestCategorizePoiAndUtils(unittest.TestCase):
    def test_kampus_classification(self):
        self.assertEqual(trig.categorize_poi("college_university", {"primary": "college_university"}), "kampus")
        self.assertEqual(trig.categorize_poi("campus_building", {"primary": "campus_building"}), "kampus")
        self.assertEqual(trig.categorize_poi("medical_school", {"primary": "medical_school"}), "kampus")

    def test_sekolah_formal_vs_bimbel_excluded(self):
        self.assertEqual(trig.categorize_poi("elementary_school", {"primary": "elementary_school"}), "sekolah")
        self.assertEqual(trig.categorize_poi("high_school", {"primary": "high_school"}), "sekolah")
        self.assertEqual(trig.categorize_poi("place_of_learning", {"primary": "school"}), "sekolah")
        self.assertEqual(
            trig.categorize_poi("vocational_and_technical_school", {"primary": "vocational_and_technical_school"}),
            "sekolah",
        )
        # Bimbel / specialty schools / generic education must be excluded
        self.assertIsNone(trig.categorize_poi("education", {"primary": "education", "hierarchy": ["education"]}))
        self.assertIsNone(trig.categorize_poi("tutoring_service", {"primary": "tutoring_service", "hierarchy": ["education", "tutoring_service"]}))
        self.assertIsNone(trig.categorize_poi("cooking_school", {"primary": "cooking_school", "hierarchy": ["education", "school", "cooking_school"]}))
        self.assertIsNone(trig.categorize_poi("language_school", {"primary": "language_school"}))
        self.assertIsNone(trig.categorize_poi("library", {"primary": "library"}))

    def test_kantor_offices_vs_banks_atms_excluded(self):
        self.assertEqual(trig.categorize_poi("government_office", {"primary": "government_office"}), "kantor")
        self.assertEqual(trig.categorize_poi("corporate_or_business_office", {"primary": "corporate_or_business_office"}), "kantor")
        self.assertEqual(trig.categorize_poi("coworking_space", {"primary": "coworking_space"}), "kantor")
        self.assertEqual(trig.categorize_poi("notary_public", {"primary": "notary_public"}), "kantor")
        # ATMs, banks, credit unions, doctors_office, community_center must not count as offices
        self.assertIsNone(trig.categorize_poi("atm", {"primary": "atm"}))
        self.assertIsNone(trig.categorize_poi("bank_or_credit_union", {"primary": "bank"}))
        self.assertIsNone(trig.categorize_poi("money_transfer_service", {"primary": "money_transfer_service"}))
        self.assertIsNone(trig.categorize_poi("doctors_office", {"primary": "doctors_office"}))
        self.assertIsNone(trig.categorize_poi("community_center", {"primary": "community_center"}))

    def test_hotel_and_kuliner_precision(self):
        self.assertEqual(trig.categorize_poi("hotel", {"primary": "hotel"}), "hotel")
        self.assertEqual(trig.categorize_poi("private_lodging", {"primary": "holiday_rental_home"}), "hotel")
        self.assertIsNone(trig.categorize_poi("hotel_supply_service", {"primary": "hotel_supply_service"}))
        self.assertEqual(trig.categorize_poi("coffee_shop", {"primary": "coffee_shop"}), "kuliner")
        self.assertIsNone(trig.categorize_poi("barber", {"primary": "barber"}))

    def test_iter_places_filters_closed_and_low_confidence(self):
        batch = pa.RecordBatch.from_pydict({
            "id": ["p1", "p2", "p3"],
            "basic_category": ["hotel", "hotel", "hotel"],
            "taxonomy": [{"primary": "hotel"}, {"primary": "hotel"}, {"primary": "hotel"}],
            "names": [{"primary": "Hotel Bagus"}, {"primary": "Hotel Tutup"}, {"primary": "Hotel Buram"}],
            "confidence": [0.88, 0.90, 0.35],
            "operating_status": ["open", "permanently_closed", None],
            "phones": [["+62361123456"], None, None],
            "websites": [["https://example.com"], None, None],
            "addresses": [[{"freeform": "Jl. Sunset Road"}], None, None],
            "bbox": [
                {"xmin": 115.16, "xmax": 115.16, "ymin": -8.68, "ymax": -8.68},
                {"xmin": 115.17, "xmax": 115.17, "ymin": -8.69, "ymax": -8.69},
                {"xmin": 115.18, "xmax": 115.18, "ymin": -8.70, "ymax": -8.70},
            ],
        })
        items = list(iter_places(batch))
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["id"], "p1")
        self.assertEqual(items[0]["phone"], "+62361123456")
        self.assertEqual(items[0]["website"], "https://example.com")
        self.assertEqual(items[0]["address"], "Jl. Sunset Road")
        self.assertAlmostEqual(items[0]["confidence"], 0.88, places=5)


if __name__ == "__main__":
    unittest.main()
