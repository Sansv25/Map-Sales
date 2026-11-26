import { NextRequest, NextResponse } from 'next/server';
import { getDbPool } from '@/lib/db';
import { rateLimit } from '@/lib/rateLimit';
import type { PlaceItem } from '@/lib/routing';

export interface NearbyPlaceItem extends PlaceItem {
  distanceMeters: number;
}

export async function GET(req: NextRequest) {
  const limited = await rateLimit(req, 'nearby', 30, '1 m');
  if (limited) return limited;

  const latStr = req.nextUrl.searchParams.get('lat');
  const lonStr = req.nextUrl.searchParams.get('lon');
  const radiusStr = req.nextUrl.searchParams.get('radius');

  const lat = Number(latStr);
  const lon = Number(lonStr);
  const radiusMeters = Math.min(3000, Math.max(200, Number(radiusStr) || 1000));

  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -9.2 || lat > -7.7 || lon < 114.0 || lon > 116.1) {
    return NextResponse.json(
      { error: 'Koordinat harus berada di wilayah Bali' },
      { status: 400 }
    );
  }

  try {
    const db = getDbPool();
    if (!db) {
      return NextResponse.json({ error: 'Database tidak terhubung' }, { status: 500 });
    }

    // Bounding-box prefilter (~1 deg lat = 111.32 km, ~1 deg lon at -8.5 deg = 110.1 km)
    const dLat = radiusMeters / 111000 + 0.002;
    const dLon = radiusMeters / 109000 + 0.002;

    const query = `
      WITH candidates AS (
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
          (
            6371000 * acos(
              LEAST(
                1.0,
                cos(radians($1)) * cos(radians(lat)) * cos(radians(lon) - radians($2))
                + sin(radians($1)) * sin(radians(lat))
              )
            )
          ) AS distance_meters
        FROM poi_places
        WHERE lat BETWEEN $1 - $3 AND $1 + $3
          AND lon BETWEEN $2 - $4 AND $2 + $4
      )
      SELECT id, h3_index, name, category, lat, lon, phone, website, address, confidence, operating_status, ROUND(distance_meters)::int AS distance_meters
      FROM candidates
      WHERE distance_meters <= $5
      ORDER BY distance_meters ASC
      LIMIT 30;
    `;

    const result = await db.query(query, [lat, lon, dLat, dLon, radiusMeters]);
    const places: NearbyPlaceItem[] = result.rows.map((r) => ({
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
      distanceMeters: Number(r.distance_meters),
    }));

    const h3Indices = Array.from(
      new Set(places.map((p) => p.h3_index).filter((v): v is string => Boolean(v)))
    ).slice(0, 5);

    return NextResponse.json(
      {
        center: { lat, lon },
        radiusMeters,
        count: places.length,
        h3Indices,
        places,
      },
      {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      }
    );
  } catch (err) {
    console.error('Nearby API Error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gagal memuat radar prospek terdekat' },
      { status: 500 }
    );
  }
}
