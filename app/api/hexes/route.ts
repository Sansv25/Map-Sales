import { NextRequest, NextResponse } from 'next/server';
import { cacheLife } from 'next/cache';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getDbPool } from '@/lib/db';
import { rateLimit } from '@/lib/rateLimit';

interface CachedHexPayload {
  rawText: string;
  etag: string;
  createdAt: number;
}

declare global {
  var __hexGeoJsonMemoryCache: CachedHexPayload | undefined;
}

const MEMORY_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

async function fetchRawHexesJson(): Promise<string | null> {
  'use cache';
  cacheLife('hours');

  // 1. Query Supabase PostGIS RPC function as raw text (avoids double JSON parse/stringify)
  const db = getDbPool();
  if (db) {
    try {
      const result = await db.query<{ raw_json: string }>(
        'SELECT get_hexes_geojson()::text AS raw_json;'
      );
      const raw = result.rows?.[0]?.raw_json;
      if (raw && raw.length > 100) {
        return raw;
      }
    } catch (dbErr) {
      console.warn('Database RPC failed, falling back to cached file:', dbErr);
    }
  }

  // 2. Fallback to cached static GeoJSON file
  try {
    const filePath = path.join(process.cwd(), 'public', 'data', 'bali_hexes.geojson');
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath, 'utf-8');
    }
  } catch (fileErr) {
    console.error('Failed to read cached GeoJSON:', fileErr);
  }

  return null;
}

function getOrBuildMemoryCache(rawText: string): CachedHexPayload {
  const existing = globalThis.__hexGeoJsonMemoryCache;
  if (
    existing &&
    Date.now() - existing.createdAt < MEMORY_CACHE_TTL_MS &&
    existing.rawText.length === rawText.length
  ) {
    return existing;
  }

  const etag = `"hexes-v4-${crypto.createHash('sha1').update(rawText.slice(0, 4096) + rawText.length).digest('hex')}"`;
  const entry: CachedHexPayload = {
    rawText,
    etag,
    createdAt: Date.now(),
  };
  globalThis.__hexGeoJsonMemoryCache = entry;
  return entry;
}

export async function GET(req: NextRequest) {
  const limited = await rateLimit(req, 'hexes', 30, '1 m');
  if (limited) return limited;

  const ifNoneMatch = req.headers.get('if-none-match') || '';
  const now = Date.now();
  let cached = globalThis.__hexGeoJsonMemoryCache;

  if (!cached || now - cached.createdAt >= MEMORY_CACHE_TTL_MS) {
    const rawText = await fetchRawHexesJson();
    if (!rawText) {
      return NextResponse.json(
        { error: 'Gagal memuat data hexagon Bali' },
        { status: 500 }
      );
    }
    cached = getOrBuildMemoryCache(rawText);
  }

  if (ifNoneMatch && ifNoneMatch === cached.etag) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: cached.etag,
        'Cache-Control': 'public, max-age=0, must-revalidate, s-maxage=3600, stale-while-revalidate=86400',
      },
    });
  }

  // Next.js production server / Vercel CDN automatically handles gzip/brotli compression
  return new NextResponse(cached.rawText, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate, s-maxage=3600, stale-while-revalidate=86400',
      ETag: cached.etag,
      Vary: 'Accept-Encoding',
    },
  });
}
