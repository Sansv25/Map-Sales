import { NextRequest, NextResponse } from 'next/server';
import { VISIT_SESSION_COOKIE } from '@/lib/visitAuth';

/**
 * Next.js 16 Proxy guard requiring an HttpOnly session cookie on write requests to /api/visits.
 * Full HMAC cryptographic verification and rate limiting run inside the Route Handler.
 */
export function proxy(req: NextRequest) {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
    const cookieVal = req.cookies.get(VISIT_SESSION_COOKIE)?.value;
    if (!cookieVal) {
      return NextResponse.json(
        { error: 'PIN sales diperlukan untuk mencatat kunjungan.' },
        { status: 401 }
      );
    }
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/api/visits/:path*'],
};
