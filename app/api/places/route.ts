import { NextRequest, NextResponse } from 'next/server';
import { cacheLife } from 'next/cache';
import { getDbPool } from '@/lib/db';

export interface PlaceItem {
  id: string;
  h3_index?: string;
  name: string;
  category: 'hotel' | 'kuliner' | 'kantor' | 'sekolah' | 'kampus';
  lat: number;
  lon: number;
}

interface PlacesQueryResult {
  places: PlaceItem[];
  totalCount: number;
}

/**
 * Fetches balanced POI places stratified across all selected H3 cells and categories
 * so dense hotel-heavy hexagons do not starve smaller hexagons or offices/cafes.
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
        ROW_NUMBER() OVER (
          PARTITION BY h3_index, category
          ORDER BY name ASC
        ) AS cat_rn,
        COUNT(*) OVER () AS total_count
      FROM poi_places
      WHERE h3_index = ANY($1::text[])
    )
    SELECT id, h3_index, name, category, lat, lon, total_count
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
  }));

  return { places, totalCount };
}

export async function GET(req: NextRequest) {
  // Read searchParams outside try/catch so Next.js 16 Cache Components can detect dynamic access cleanly
  const h3Param = req.nextUrl.searchParams.get('h3');

  if (!h3Param) {
    return NextResponse.json({ error: 'Parameter h3 diperlukan' }, { status: 400 });
  }

  const h3List = Array.from(
    new Set(
      h3Param
        .split(',')
        .map((s) => s.trim())
        .filter((s) => /^[0-9a-f]{15}$/i.test(s))
    )
  ).sort();

  if (h3List.length === 0) {
    return NextResponse.json({ error: 'Parameter h3 tidak valid' }, { status: 400 });
  }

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
