import { NextRequest, NextResponse, connection } from 'next/server';
import { rateLimit } from '@/lib/rateLimit';
import {
  VISIT_SESSION_COOKIE,
  isVisitPinConfigured,
  verifySalesPin,
  signVisitToken,
  verifyVisitToken,
} from '@/lib/visitAuth';

export async function GET(req: NextRequest) {
  await connection();
  const configured = isVisitPinConfigured();
  const token = req.cookies.get(VISIT_SESSION_COOKIE)?.value;
  const verified = configured ? verifyVisitToken(token) : { valid: false };
  return NextResponse.json({
    configured,
    authenticated: verified.valid,
    repLabel: verified.valid ? verified.repLabel || '' : '',
  });
}

export async function POST(req: NextRequest) {
  const limited = await rateLimit(req, 'pin-auth', 5, '15 m');
  if (limited) return limited;

  if (!isVisitPinConfigured()) {
    return NextResponse.json(
      { error: 'SALES_PIN belum dikonfigurasi di server.' },
      { status: 503 }
    );
  }

  let body: { pin?: unknown; repLabel?: unknown };
  try {
    body = (await req.json()) as { pin?: unknown; repLabel?: unknown };
  } catch {
    return NextResponse.json({ error: 'Format JSON tidak valid.' }, { status: 400 });
  }

  const pin = typeof body.pin === 'string' ? body.pin : '';
  const repLabel = typeof body.repLabel === 'string' ? body.repLabel.trim().slice(0, 40) : '';

  if (!verifySalesPin(pin)) {
    return NextResponse.json({ error: 'PIN sales salah.' }, { status: 401 });
  }

  const token = signVisitToken(repLabel);
  if (!token) {
    return NextResponse.json(
      { error: 'Konfigurasi sesi server belum lengkap.' },
      { status: 503 }
    );
  }

  const res = NextResponse.json({ ok: true, authenticated: true, repLabel });
  res.cookies.set(VISIT_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 12,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true, authenticated: false });
  res.cookies.delete(VISIT_SESSION_COOKIE);
  return res;
}
