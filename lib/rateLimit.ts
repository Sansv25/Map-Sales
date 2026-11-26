import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { NextResponse } from 'next/server';

type Window = Parameters<typeof Ratelimit.slidingWindow>[1];
const limiters = new Map<string, Ratelimit>();

function getLimiter(name: string, max: number, window: Window): Ratelimit {
  const key = `${name}:${max}:${window}`;
  let rl = limiters.get(key);
  if (!rl) {
    rl = new Ratelimit({
      redis: Redis.fromEnv(),
      limiter: Ratelimit.slidingWindow(max, window),
      prefix: `rl:${name}`,
    });
    limiters.set(key, rl);
  }
  return rl;
}

/**
 * Returns a 429 response when over the limit, otherwise null.
 * Acts as a no-op if Upstash Redis environment variables are not configured.
 */
export async function rateLimit(
  req: Request,
  name: string,
  max: number,
  window: Window
): Promise<NextResponse | null> {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    if (process.env.NODE_ENV === 'production') {
      console.warn(`Rate limit nonaktif (${name}): env Upstash belum diset`);
    }
    return null;
  }

  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'anon';
    const { success } = await getLimiter(name, max, window).limit(`${name}:${ip}`);
    return success
      ? null
      : NextResponse.json(
          { error: 'Terlalu banyak permintaan. Coba lagi sebentar lagi.' },
          { status: 429 }
        );
  } catch (err) {
    console.warn(`Rate limit error (${name}), allowing request:`, err);
    return null;
  }
}
