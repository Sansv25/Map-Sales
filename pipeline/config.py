"""
Configuration for Peta Peluang WiFi Bali pipeline.
All constants and tunable parameters live here.
"""

import os
from pathlib import Path
from typing import Dict

# Load .env.local or .env if present
env_local = Path(__file__).resolve().parent.parent / ".env.local"
env_file = Path(__file__).resolve().parent.parent / ".env"

if env_local.exists():
    with open(env_local, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip())
elif env_file.exists():
    with open(env_file, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip())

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

BALI_BBOX_TUPLE = (
    BALI_BBOX["west"],
    BALI_BBOX["south"],
    BALI_BBOX["east"],
    BALI_BBOX["north"],
)

# ---------------------------------------------------------------------------
# H3 resolution
# Res 8 ≈ 0.74 km² per hexagon, ~7 500 - 8 000 land hexagons for Bali
# ---------------------------------------------------------------------------
H3_RESOLUTION = 8

# ---------------------------------------------------------------------------
# Default scoring weights (must sum to 1.0)
# Matches frontend lib/scoring.ts DEFAULT_SCORING_WEIGHTS
# ---------------------------------------------------------------------------
DEFAULT_WEIGHTS: Dict[str, float] = {
    "building": 0.25,
    "population": 0.20,
    "trigger": 0.20,
    "internet_gap": 0.15,
    "pln": 0.10,
    "economy": 0.10,
}

# ---------------------------------------------------------------------------
# Minimum building threshold
# Hexagons with fewer buildings than this are marked excluded = true
# ---------------------------------------------------------------------------
MIN_BUILDING_THRESHOLD = 10

# ---------------------------------------------------------------------------
# POI filtering & Ookla quality thresholds
# ---------------------------------------------------------------------------
MIN_POI_CONFIDENCE = 0.5
MIN_OOKLA_TESTS = 5
OOKLA_YEAR = os.getenv("OOKLA_YEAR")
OOKLA_QUARTER = os.getenv("OOKLA_QUARTER")
OOKLA_MISSING_INTERNET_GAP = 0.5  # neutral value when no Ookla data

# ---------------------------------------------------------------------------
# Database and Supabase connection (must be supplied via environment / .env.local)
# Pipeline writer uses DATABASE_URL_ADMIN and falls back to DATABASE_URL.
# ---------------------------------------------------------------------------
DATABASE_URL = os.getenv("DATABASE_URL_ADMIN") or os.getenv("DATABASE_URL", "")
SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")

# ---------------------------------------------------------------------------
# Data paths (relative to repo root)
# ---------------------------------------------------------------------------
REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = REPO_ROOT / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)
