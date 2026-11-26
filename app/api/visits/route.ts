import { NextRequest, NextResponse, connection } from 'next/server';
import { getDbPool } from '@/lib/db';
import { rateLimit } from '@/lib/rateLimit';
import { MAX_SELECTED_HEX, parseAndValidateH3List } from '@/lib/queryValidation';
import {
  VISIT_SESSION_COOKIE,
  isVisitPinConfigured,
  verifyVisitToken,
  sanitizeVisitInput,
} from '@/lib/visitAuth';

export async function GET(req: NextRequest) {
  await connection();
  const limited = await rateLimit(req, 'visits-read', 60, '1 m');
  if (limited) return limited;

  const h3Param = req.nextUrl.searchParams.get('h3');
  if (!h3Param) {
    return NextResponse.json({ error: 'Parameter h3 diperlukan' }, { status: 400 });
  }

  const parsed = parseAndValidateH3List(h3Param, MAX_SELECTED_HEX);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const db = getDbPool();
  if (!db) {
    return NextResponse.json({ enabled: isVisitPinConfigured(), visits: {} });
  }

  try {
    const result = await db.query(
      `SELECT poi_id, h3_index, status, note, visited_at, rep_label
       FROM public.visits
       WHERE h3_index = ANY($1::text[]);`,
      [parsed.h3List]
    );
    const visits: Record<string, unknown> = {};
    for (const r of result.rows) {
      visits[r.poi_id] = {
        poi_id: r.poi_id,
        h3_index: r.h3_index,
        status: r.status,
        note: r.note || '',
        visited_at: r.visited_at,
        rep_label: r.rep_label || '',
      };
    }
    return NextResponse.json({ enabled: isVisitPinConfigured(), visits });
  } catch (err) {
    console.warn('Visits read unavailable:', err);
    return NextResponse.json({ enabled: isVisitPinConfigured(), visits: {} });
  }
}

export async function POST(req: NextRequest) {
  const limited = await rateLimit(req, 'visits-write', 30, '1 m');
  if (limited) return limited;

  if (!isVisitPinConfigured()) {
    return NextResponse.json(
      { error: 'Pencatatan kunjungan dinonaktifkan karena SALES_PIN belum diset.' },
      { status: 503 }
    );
  }

  const token = req.cookies.get(VISIT_SESSION_COOKIE)?.value;
  const session = verifyVisitToken(token);
  if (!session.valid) {
    return NextResponse.json(
      { error: 'Sesi PIN tidak valid atau kedaluwarsa. Masukkan ulang PIN sales.' },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Format JSON tidak valid.' }, { status: 400 });
  }

  const validated = sanitizeVisitInput(body, session.repLabel || '');
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  const db = getDbPool();
  if (!db) {
    return NextResponse.json({ error: 'Database tidak terhubung.' }, { status: 503 });
  }

  const { poi_id, h3_index, status, note, rep_label } = validated.data;
  try {
    const res = await db.query(
      `INSERT INTO public.visits (poi_id, h3_index, status, note, rep_label, visited_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (poi_id) DO UPDATE SET
         h3_index = EXCLUDED.h3_index,
         status = EXCLUDED.status,
         note = EXCLUDED.note,
         rep_label = EXCLUDED.rep_label,
         visited_at = now()
       RETURNING poi_id, h3_index, status, note, visited_at, rep_label;`,
      [poi_id, h3_index, status, note, rep_label]
    );
    return NextResponse.json({ ok: true, visit: res.rows[0] });
  } catch (err) {
    console.error('Visits write failed:', err);
    return NextResponse.json(
      { error: 'Gagal menyimpan status kunjungan ke database.' },
      { status: 500 }
    );
  }
}
