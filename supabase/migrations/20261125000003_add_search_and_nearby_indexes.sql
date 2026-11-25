-- Supabase Migration: 20261125000003_add_search_and_nearby_indexes.sql
-- Adds trigram search index on poi_places.name and spatial B-tree index on (lat, lon)
-- for fast global search and 1km nearby radar queries.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_poi_places_name_trgm
    ON poi_places USING gin (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_poi_places_lat_lon
    ON poi_places (lat, lon);
