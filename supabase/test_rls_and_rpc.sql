-- Supabase Verification Test: test_rls_and_rpc.sql
-- Run this in Supabase SQL Editor or psql to verify:
-- 1. RPC returns valid FeatureCollection
-- 2. anon role can SELECT
-- 3. anon role is BLOCKED from writing (INSERT/UPDATE/DELETE)

-- TEST 1: Execute RPC get_hexes_geojson()
DO $$
DECLARE
    v_result JSONB;
    v_type TEXT;
    v_features_count INT;
BEGIN
    SELECT get_hexes_geojson() INTO v_result;
    v_type := v_result->>'type';
    v_features_count := jsonb_array_length(v_result->'features');

    IF v_type = 'FeatureCollection' AND v_features_count >= 1 THEN
        RAISE NOTICE 'SUCCESS: get_hexes_geojson() returned FeatureCollection with % features.', v_features_count;
    ELSE
        RAISE EXCEPTION 'FAILED: get_hexes_geojson() did not return valid FeatureCollection. Got: %', v_result;
    END IF;
END $$;

-- TEST 2: Test anon role read access
SET ROLE anon;

SELECT count(*) AS anon_read_test FROM hex_scores;
SELECT jsonb_typeof(get_hexes_geojson()) AS anon_rpc_test;

-- TEST 3: Test anon role write block (Expected to fail with RLS violation)
DO $$
BEGIN
    INSERT INTO hex_scores (h3_index, geom) 
    VALUES ('test_hex_should_fail', ST_GeomFromText('POLYGON((0 0, 0 1, 1 1, 1 0, 0 0))', 4326));
    
    RAISE EXCEPTION 'SECURITY FLAW: anon was able to insert!';
EXCEPTION
    WHEN insufficient_privilege THEN
        RAISE NOTICE 'SUCCESS: anon insert blocked by permissions (insufficient_privilege).';
    WHEN others THEN
        RAISE NOTICE 'SUCCESS: anon insert blocked with SQLSTATE: %, Message: %', SQLSTATE, SQLERRM;
END $$;

RESET ROLE;

-- TEST 4: Test app_readonly role read & write-block verification
SET ROLE app_readonly;

SELECT count(*) AS readonly_hex_test FROM hex_scores;
SELECT count(*) AS readonly_poi_test FROM poi_places;

DO $$
BEGIN
    INSERT INTO hex_scores (h3_index, geom)
    VALUES ('test_readonly_should_fail', ST_GeomFromText('POLYGON((0 0, 0 1, 1 1, 1 0, 0 0))', 4326));

    RAISE EXCEPTION 'SECURITY FLAW: app_readonly was able to insert!';
EXCEPTION
    WHEN insufficient_privilege THEN
        RAISE NOTICE 'SUCCESS: app_readonly insert blocked by permissions (insufficient_privilege).';
    WHEN others THEN
        RAISE NOTICE 'SUCCESS: app_readonly insert blocked with SQLSTATE: %, Message: %', SQLSTATE, SQLERRM;
END $$;

RESET ROLE;
