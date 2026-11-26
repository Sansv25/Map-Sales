import crypto from 'crypto';

/**
 * Generates a strong SHA-1 ETag over the entire raw JSON payload string
 * so any byte change anywhere in the 8,700 hexagon dataset invalidates client caches.
 */
export function makeStrongHexEtag(raw: string): string {
  return `"hexes-${crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16)}"`;
}
