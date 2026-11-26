"""
pipeline/10_load_places_supabase.py
Upserts enriched named places (with phone, website, address, confidence, operating_status)
into Supabase poi_places table using admin connection (DATABASE_URL_ADMIN / DATABASE_URL).
"""

import time
import pandas as pd
import psycopg2
from psycopg2.extras import execute_values

from config import DATA_DIR, DATABASE_URL


def _clean_opt_str(val):
    if val is None or (isinstance(val, float) and val != val):
        return None
    s = str(val).strip()
    return s if s else None


def _clean_opt_float(val):
    if val is None or (isinstance(val, float) and val != val):
        return None
    return float(val)


def load_places():
    print("=== 10_load_places_supabase: Loading Enriched POI Places into Supabase ===")
    start_time = time.time()

    if not DATABASE_URL:
        raise RuntimeError("DATABASE_URL_ADMIN or DATABASE_URL must be configured")

    places_file = DATA_DIR / "places_detail.parquet"
    if not places_file.exists():
        raise FileNotFoundError(f"Places detail file not found: {places_file}")

    df = pd.read_parquet(places_file)
    print(f"Loaded {len(df):,} places from parquet.")

    print("Connecting to Supabase...")
    conn = psycopg2.connect(DATABASE_URL)
    conn.autocommit = False
    cur = conn.cursor()

    print("Ensuring poi_places table, enrichment columns, and indexes...")
    cur.execute("""
    CREATE TABLE IF NOT EXISTS poi_places (
        id TEXT PRIMARY KEY,
        h3_index TEXT NOT NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        lat DOUBLE PRECISION NOT NULL,
        lon DOUBLE PRECISION NOT NULL
    );
    ALTER TABLE public.poi_places
        ADD COLUMN IF NOT EXISTS phone text,
        ADD COLUMN IF NOT EXISTS website text,
        ADD COLUMN IF NOT EXISTS address text,
        ADD COLUMN IF NOT EXISTS confidence real,
        ADD COLUMN IF NOT EXISTS operating_status text;
    CREATE INDEX IF NOT EXISTS idx_poi_places_h3 ON poi_places(h3_index);
    CREATE INDEX IF NOT EXISTS idx_poi_places_h3_conf ON public.poi_places (h3_index, confidence DESC NULLS LAST);
    ALTER TABLE poi_places ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Allow public read access on poi_places" ON poi_places;
    CREATE POLICY "Allow public read access on poi_places" ON poi_places FOR SELECT USING (true);
    GRANT SELECT ON poi_places TO anon, authenticated, app_readonly;
    """)
    conn.commit()

    has_phone = "phone" in df.columns
    has_website = "website" in df.columns
    has_address = "address" in df.columns
    has_conf = "confidence" in df.columns
    has_status = "operating_status" in df.columns

    tuples = [
        (
            row["id"],
            row["h3_index"],
            row["name"],
            row["category"],
            float(row["lat"]),
            float(row["lon"]),
            _clean_opt_str(row["phone"]) if has_phone else None,
            _clean_opt_str(row["website"]) if has_website else None,
            _clean_opt_str(row["address"]) if has_address else None,
            _clean_opt_float(row["confidence"]) if has_conf else None,
            _clean_opt_str(row["operating_status"]) if has_status else None,
        )
        for _, row in df.iterrows()
    ]

    insert_query = """
    INSERT INTO poi_places (
        id, h3_index, name, category, lat, lon,
        phone, website, address, confidence, operating_status
    )
    VALUES %s
    ON CONFLICT (id) DO UPDATE SET
        h3_index = EXCLUDED.h3_index,
        name = EXCLUDED.name,
        category = EXCLUDED.category,
        lat = EXCLUDED.lat,
        lon = EXCLUDED.lon,
        phone = EXCLUDED.phone,
        website = EXCLUDED.website,
        address = EXCLUDED.address,
        confidence = EXCLUDED.confidence,
        operating_status = EXCLUDED.operating_status;
    """

    batch_size = 2000
    total = len(tuples)
    print(f"Upserting {total:,} rows in batches of {batch_size}...")

    for i in range(0, total, batch_size):
        batch = tuples[i : i + batch_size]
        execute_values(cur, insert_query, batch, page_size=batch_size)
        if (i + len(batch)) % 10000 == 0 or (i + len(batch)) == total:
            print(f"  Upserted {i + len(batch):,} / {total:,} places ({time.time() - start_time:.1f}s)...")

    # Purge stale v1 places (removed banks/ATMs/bimbel/low-conf/closed) atomically before commit
    valid_ids = [t[0] for t in tuples]
    cur.execute("DELETE FROM poi_places WHERE NOT (id = ANY(%s));", (valid_ids,))
    deleted_stale = cur.rowcount
    conn.commit()
    print(f"Purged {deleted_stale:,} stale POI rows no longer in places_detail.parquet.")

    cur.execute("SELECT count(*) FROM poi_places;")
    count = cur.fetchone()[0]
    print(f"Total verified rows in poi_places: {count:,}")

    cur.close()
    conn.close()
    print(f"Completed in {time.time() - start_time:.1f}s.")


if __name__ == "__main__":
    load_places()
