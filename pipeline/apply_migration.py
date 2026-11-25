import os
import psycopg2
from config import DATABASE_URL

def run():
    if not DATABASE_URL:
        raise RuntimeError("DATABASE_URL environment variable is required (configure it in .env.local)")
    print("Connecting to database...")
    conn = psycopg2.connect(DATABASE_URL)
    conn.autocommit = True
    cur = conn.cursor()

    migration_file = os.path.join(os.path.dirname(__file__), "..", "supabase", "migrations", "20261123000001_create_hex_scores.sql")
    print(f"Applying migration: {migration_file}")
    with open(migration_file, "r", encoding="utf-8") as f:
        sql = f.read()
    cur.execute(sql)
    print("Migration applied successfully!")

    seed_file = os.path.join(os.path.dirname(__file__), "..", "supabase", "seed.sql")
    print(f"Applying seed: {seed_file}")
    with open(seed_file, "r", encoding="utf-8") as f:
        seed_sql = f.read()
    cur.execute(seed_sql)
    print("Seed data inserted successfully!")

    print("Verifying RPC get_hexes_geojson()...")
    cur.execute("SELECT get_hexes_geojson();")
    result = cur.fetchone()[0]
    feature_count = len(result.get("features", []))
    print(f"RPC output verified! GeoJSON type: {result.get('type')}, Features count: {feature_count}")

    for idx, feature in enumerate(result.get("features", [])):
        props = feature.get("properties", {})
        print(f"  Hex {idx+1}: {props.get('h3_index')} - {props.get('kabupaten')} / {props.get('kecamatan')} ({props.get('desa')}), excluded: {props.get('excluded')}")

    cur.close()
    conn.close()

if __name__ == "__main__":
    run()
