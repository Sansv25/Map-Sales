import { NextRequest, NextResponse } from 'next/server';
import { cacheLife } from 'next/cache';
import { getDbPool } from '@/lib/db';
import { rateLimit } from '@/lib/rateLimit';
import { escapeLike } from '@/lib/queryValidation';
import type { PlaceItem } from '@/lib/routing';

async function searchPlacesInDb(normalizedQuery: string): Promise<PlaceItem[]> {
  'use cache';
  cacheLife('hours');

  const db = getDbPool();
  if (!db) {
    throw new Error('Database tidak terhubung');
  }

  const escaped = escapeLike(normalizedQuery);
  const containsPattern = `%${escaped}%`;
  const prefixPattern = `${escaped}%`;

  const query = `
    SELECT id, h3_index, name, category, lat, lon, phone, website, address, confidence, operating_status
    FROM poi_places
    WHERE name ILIKE $1
    ORDER BY
      CASE WHEN name ILIKE $2 THEN 0 ELSE 1 END,
      confidence DESC NULLS LAST,
      CASE category
        WHEN 'hotel' THEN 1
        WHEN 'kantor' THEN 2
        WHEN 'kuliner' THEN 3
        WHEN 'kampus' THEN 4
        ELSE 5
      END,
      name ASC
    LIMIT 12;
  `;

  const result = await db.query(query, [containsPattern, prefixPattern]);
  return result.rows.map((r) => ({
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
}

export async function GET(req: NextRequest) {
  const limited = await rateLimit(req, 'search', 60, '1 m');
  if (limited) return limited;

  const rawQ = (req.nextUrl.searchParams.get('q') || '').trim();

  if (rawQ.length < 2) {
    return NextResponse.json({ places: [] }, { status: 200 });
  }

  const normalized = rawQ.slice(0, 60).toLowerCase();

  try {
    const places = await searchPlacesInDb(normalized);
    return NextResponse.json(
      { query: rawQ, count: places.length, places },
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
        },
      }
    );
  } catch (err) {
    console.error('Search API Error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gagal mencari tempat' },
      { status: 500 }
    );
  }
}
