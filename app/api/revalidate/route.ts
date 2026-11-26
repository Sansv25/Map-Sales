import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import crypto from 'crypto';

export async function POST(req: NextRequest) {
  const secret = process.env.REVALIDATE_SECRET ?? '';
  const given = req.headers.get('x-revalidate-secret') ?? '';

  const secretBuf = Buffer.from(secret);
  const givenBuf = Buffer.from(given);
  const ok =
    secretBuf.length > 0 &&
    givenBuf.length === secretBuf.length &&
    crypto.timingSafeEqual(givenBuf, secretBuf);

  if (!ok) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  revalidateTag('hexes', { expire: 0 });
  return NextResponse.json({ ok: true });
}
