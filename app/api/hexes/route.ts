import { NextRequest, NextResponse } from 'next/server';
import { cacheLife, cacheTag } from 'next/cache';
import fs from 'fs/promises';
import path from 'path';
import { getDbPool } from '@/lib/db';
import { rateLimit } from '@/lib/rateLimit';
import { OOKLA_ENABLED } from '@/lib/scoring';
import { makeStrongHexEtag } from '@/lib/hexCache';

interface HexPayload {
  raw: string;
  etag: string;
  source: 'db' | 'static';
}

async function loadFromDb(includeOokla: boolean): Promise<HexPayload> {
  'use cache';
  cacheLife('hours');
  cacheTag('hexes');

  const db = getDbPool();
  if (!db) {
    throw new Error('DATABASE_URL belum diset');
  }

  const r = await db.query<{ raw: string }>(
    'SELECT get_hexes_compact($1)::text AS raw;',
    [includeOokla]
  );
  const raw = r.rows[0]?.raw;
  if (!raw || raw.length < 100) {
    throw new Error('RPC mengembalikan data kosong');
  }

  return {
    raw,
    etag: makeStrongHexEtag(raw),
    source: 'db',
  };
}

async function loadFromStatic(): Promise<HexPayload | null> {
  try {
    const raw = await fs.readFile(
      path.join(process.cwd(), 'data-fallback', 'bali_hexes.compact.json'),
      'utf-8'
    );
    return {
      raw,
      etag: makeStrongHexEtag(raw),
      source: 'static',
    };
  } catch (err) {
    console.error('Failed to read compact static fallback:', err);
    return null;
  }
}

export async function GET(req: NextRequest) {
  // Read request headers up front so Next.js treats this route as runtime-dynamic during build
  const ifNoneMatch = req.headers.get('if-none-match');

  const limited = await rateLimit(req, 'hexes', 30, '1 m');
  if (limited) return limited;

  let payload: HexPayload | null;
  try {
    payload = await loadFromDb(OOKLA_ENABLED);
  } catch (err) {
    console.error('Memuat dari DB gagal, memakai fallback statis:', err);
    payload = await loadFromStatic();
  }

  if (!payload) {
    return NextResponse.json(
      { error: 'Gagal memuat data hexagon Bali' },
      { status: 500 }
    );
  }

  // Static fallback must not sit in CDN cache
  const cacheControl =
    payload.source === 'db'
      ? 'public, max-age=0, must-revalidate, s-maxage=300, stale-while-revalidate=600'
      : 'public, max-age=0, must-revalidate';

  const headers: Record<string, string> = {
    ETag: payload.etag,
    'Cache-Control': cacheControl,
    'X-Data-Source': payload.source,
    Vary: 'Accept-Encoding',
  };

  if (ifNoneMatch === payload.etag) {
    return new NextResponse(null, { status: 304, headers });
  }

  return new NextResponse(payload.raw, {
    status: 200,
    headers: {
      ...headers,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}
