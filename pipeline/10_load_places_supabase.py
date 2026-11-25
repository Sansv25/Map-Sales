"""
pipeline/10_load_places_supabase.py
Creates poi_places table and batch upserts 55,858 named places into Supabase.
"""

import time
from pathlib import Path
import psycopg2
from psycopg2.extras import execute_values
import pandas as pd

from config import DATA_DIR, DATABASE_URL

def load_places():
    print("=== 10_load_places_supabase: Loading POI Places into Supabase ===")
    start_time = time.time()

    places_file = DATA_DIR / "places_detail.parquet"
    if not places_file.exists():
        raise FileNotFoundError(f"Places detail file not found: {places_file}")

    df = pd.read_parquet(places_file)
    print(f"Loaded {len(df):,} places from parquet.")

    print("Connecting to Supabase...")
    conn = psycopg2.connect(DATABASE_URL)
    conn.autocommit = False
    cur = conn.cursor()

    print("Creating poi_places table and indexes...")
    cur.execute("""
    CREATE TABLE IF NOT EXISTS poi_places (
        id TEXT PRIMARY KEY,
        h3_index TEXT NOT NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        lat FLOAT NOT NULL,
        lon FLOAT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_poi_places_h3 ON poi_places(h3_index);
    ALTER TABLE poi_places ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Allow public read access on poi_places" ON poi_places;
    CREATE POLICY "Allow public read access on poi_places" ON poi_places FOR SELECT USING (true);
    GRANT SELECT ON poi_places TO anon, authenticated;
    """)
    conn.commit()

    tuples = [
        (row["id"], row["h3_index"], row["name"], row["category"], float(row["lat"]), float(row["lon"]))
        for _, row in df.iterrows()
    ]

    insert_query = """
    INSERT INTO poi_places (id, h3_index, name, category, lat, lon)
    VALUES %s
    ON CONFLICT (id) DO UPDATE SET
        h3_index = EXCLUDED.h3_index,
        name = EXCLUDED.name,
        category = EXCLUDED.category,
        lat = EXCLUDED.lat,
        lon = EXCLUDED.lon;
    """

    batch_size = 2000
    total = len(tuples)
    print(f"Upserting {total:,} rows in batches of {batch_size}...")

    for i in range(0, total, batch_size):
        batch = tuples[i : i + batch_size]
        execute_values(cur, insert_query, batch, page_size=batch_size)
        conn.commit()
        if (i + len(batch)) % 10000 == 0 or (i + len(batch)) == total:
            print(f"  Upserted {i + len(batch):,} / {total:,} places ({time.time() - start_time:.1f}s)...")

    cur.execute("SELECT count(*) FROM poi_places;")
    count = cur.fetchone()[0]
    print(f"Total verified rows in poi_places: {count:,}")

    cur.close()
    conn.close()
    print(f"Completed in {time.time() - start_time:.1f}s.")

if __name__ == "__main__":
    load_places()
