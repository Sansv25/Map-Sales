import { NextRequest, NextResponse } from 'next/server';
import { cacheLife } from 'next/cache';
import { getDbPool } from '@/lib/db';
import { rateLimit } from '@/lib/rateLimit';
import { MAX_SELECTED_HEX, parseAndValidateH3List } from '@/lib/queryValidation';
import type { PlaceItem } from '@/lib/routing';

export type { PlaceItem };

interface PlacesQueryResult {
  places: PlaceItem[];
  totalCount: number;
}

/**
 * Fetches balanced POI places stratified across all selected H3 cells and categories
 * so dense hotel-heavy hexagons do not starve smaller hexagons or offices/cafes.
 * Orders by confidence DESC NULLS LAST, md5(id) so sampling does not bias toward 'A' names (C6).
 */
async function fetchBalancedPlaces(sortedH3Key: string): Promise<PlacesQueryResult> {
  'use cache';
  cacheLife('hours');

  const h3List = sortedH3Key.split(',');
  const db = getDbPool();
  if (!db) {
    throw new Error('Database tidak terhubung');
  }

  const query = `
    WITH cat_ranked AS (
      SELECT
        id,
        h3_index,
        name,
        category,
        lat,
        lon,
        phone,
        website,
        address,
        confidence,
        operating_status,
        ROW_NUMBER() OVER (
          PARTITION BY h3_index, category
          ORDER BY confidence DESC NULLS LAST, md5(id)
        ) AS cat_rn,
        COUNT(*) OVER () AS total_count
      FROM poi_places
      WHERE h3_index = ANY($1::text[])
    )
    SELECT id, h3_index, name, category, lat, lon, phone, website, address, confidence, operating_status, total_count
    FROM cat_ranked
    ORDER BY
      cat_rn ASC,
      h3_index ASC,
      CASE category
        WHEN 'hotel' THEN 1
        WHEN 'kantor' THEN 2
        WHEN 'kuliner' THEN 3
        WHEN 'kampus' THEN 4
        ELSE 5
      END
    LIMIT 250;
  `;

  const result = await db.query(query, [h3List]);
  const totalCount = result.rows.length > 0 ? Number(result.rows[0].total_count) : 0;

  const places: PlaceItem[] = result.rows.map((r) => ({
    id: r.id,
    h3_index: r.h3_index,
    name: r.name,
    category: r.category,
    lat: Number(r.lat),
    lon: Number(r.lon),
    phone: r.phone ?? null,
    website: r.website ?? null,
    address: r.address ?? null,
    confidence: r.confidence !== null && r.confidence !== undefined ? Number(r.confidence) : null,
    operating_status: r.operating_status ?? null,
  }));

  return { places, totalCount };
}

export async function GET(req: NextRequest) {
  const limited = await rateLimit(req, 'places', 60, '1 m');
  if (limited) return limited;

  // Read searchParams outside try/catch so Next.js 16 Cache Components can detect dynamic access cleanly
  const h3Param = req.nextUrl.searchParams.get('h3');

  if (!h3Param) {
    return NextResponse.json({ error: 'Parameter h3 diperlukan' }, { status: 400 });
  }

  const parsed = parseAndValidateH3List(h3Param, MAX_SELECTED_HEX);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }
  const h3List = parsed.h3List;

  try {
    const { places, totalCount } = await fetchBalancedPlaces(h3List.join(','));

    return NextResponse.json(
      {
        h3_indices: h3List,
        count: places.length,
        total_in_area: totalCount,
        truncated: totalCount > places.length,
        places,
      },
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
        },
      }
    );
  } catch (err) {
    console.error('Error fetching places:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gagal memuat tempat' },
      { status: 500 }
    );
  }
}
