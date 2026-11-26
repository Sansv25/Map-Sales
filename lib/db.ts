import { Pool, PoolConfig } from 'pg';

declare global {
  var __mapsalesPgPool: Pool | undefined;
}

function sslConfig(): PoolConfig['ssl'] {
  const ca = process.env.DATABASE_CA_CERT?.replace(/\\n/g, '\n');
  if (ca) {
    return { ca, rejectUnauthorized: true };
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('DATABASE_CA_CERT wajib diset di production');
  }
  return { rejectUnauthorized: false }; // development only
}

/**
 * Shared PostgreSQL connection pool stored on globalThis so Next.js route handlers
 * reuse persistent TLS connections configured for serverless transaction pooling.
 */
export function getDbPool(): Pool | null {
  const connStr = process.env.DATABASE_URL;
  if (!connStr) return null;

  if (!globalThis.__mapsalesPgPool) {
    globalThis.__mapsalesPgPool = new Pool({
      connectionString: connStr,
      ssl: sslConfig(),
      max: 3,
      statement_timeout: 10_000,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
  }

  return globalThis.__mapsalesPgPool;
}
