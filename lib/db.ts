import { Pool } from 'pg';

declare global {
  var __mapsalesPgPool: Pool | undefined;
}

/**
 * Shared PostgreSQL connection pool stored on globalThis so Next.js route handlers
 * and HMR reloads reuse persistent TLS connections instead of opening new handshakes.
 */
export function getDbPool(): Pool | null {
  const connStr = process.env.DATABASE_URL;
  if (!connStr) return null;

  if (!globalThis.__mapsalesPgPool) {
    globalThis.__mapsalesPgPool = new Pool({
      connectionString: connStr,
      ssl: { rejectUnauthorized: false },
      max: 8,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });
  }

  return globalThis.__mapsalesPgPool;
}
