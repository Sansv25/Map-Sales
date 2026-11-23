"""
Configuration for Peta Peluang WiFi Bali pipeline.
All constants and tunable parameters live here.
"""

import os
from dataclasses import dataclass, field
from typing import Dict

# ---------------------------------------------------------------------------
# Bali bounding box (WGS 84)
# Covers the main island of Bali plus Nusa Penida, Nusa Lembongan, Nusa Ceningan
# ---------------------------------------------------------------------------
BALI_BBOX = {
    "west": 114.4,
    "south": -8.86,
    "east": 115.72,
    "north": -8.0,
}

# Convenience tuple (minx, miny, maxx, maxy) for libraries that expect it
BALI_BBOX_TUPLE = (
    BALI_BBOX["west"],
    BALI_BBOX["south"],
    BALI_BBOX["east"],
    BALI_BBOX["north"],
)

# ---------------------------------------------------------------------------
# H3 resolution
# Res 8 ≈ 0.74 km² per hexagon, ~8 000 hexagons for Bali
# ---------------------------------------------------------------------------
H3_RESOLUTION = 8

# ---------------------------------------------------------------------------
# Default scoring weights (must sum to 1.0)
# ---------------------------------------------------------------------------
DEFAULT_WEIGHTS: Dict[str, float] = {
    "building": 0.30,
    "population": 0.25,
    "trigger": 0.25,
    "internet_gap": 0.20,
}

# ---------------------------------------------------------------------------
# Minimum building threshold
# Hexagons with fewer buildings than this are excluded from ranking
# (they still appear on the map but are marked excluded = true)
# ---------------------------------------------------------------------------
MIN_BUILDING_THRESHOLD = 10

# ---------------------------------------------------------------------------
# Ookla defaults
# ---------------------------------------------------------------------------
OOKLA_MISSING_INTERNET_GAP = 0.5  # neutral value when no Ookla data

# ---------------------------------------------------------------------------
# Supabase connection (from environment)
# ---------------------------------------------------------------------------
SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")

# ---------------------------------------------------------------------------
# Data paths (relative to repo root)
# ---------------------------------------------------------------------------
DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data")

# ---------------------------------------------------------------------------
# Overture Maps release version — update when a newer release is available
# ---------------------------------------------------------------------------
OVERTURE_RELEASE = "2026-11-18.0"
OVERTURE_S3_BASE = f"s3://overturemaps-us-west-2/release/{OVERTURE_RELEASE}"
