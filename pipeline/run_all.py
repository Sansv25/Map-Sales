"""Run the full pipeline in the correct order. Usage: python pipeline/run_all.py [--from 05] [--to 07]"""

import argparse
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ORDER = [
    "01_boundaries",
    "02_buildings",
    "03_population",
    "04_triggers",
    "05_ookla",
    "08_pln_infrastructure",
    "06_build_hex",
    "07_load_supabase",
    "09_extract_places_detail",
    "10_load_places_supabase",
]


def main():
    ap = argparse.ArgumentParser(description="Run Map-Sales pipeline scripts in dependency order.")
    ap.add_argument("--from", dest="start", default=ORDER[0][:2], help="Two-digit prefix to start from (e.g. 04)")
    ap.add_argument("--to", dest="end", default=ORDER[-1][:2], help="Two-digit prefix to stop at (e.g. 07)")
    args = ap.parse_args()

    idx_map = {step[:2]: i for i, step in enumerate(ORDER)}
    if args.start not in idx_map or args.end not in idx_map:
        raise ValueError(f"Step prefix must be one of {list(idx_map.keys())}")

    i_start = idx_map[args.start]
    i_end = idx_map[args.end]
    if i_start > i_end:
        raise ValueError(f"--from {args.start} comes after --to {args.end} in execution order {ORDER}")

    names = ORDER[i_start : i_end + 1]
    for step in names:
        print(f"\n=== {step} ===")
        subprocess.run([sys.executable, str(HERE / f"{step}.py")], cwd=HERE.parent, check=True)


if __name__ == "__main__":
    main()
