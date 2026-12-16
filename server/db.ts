import 'dotenv/config';
import pg, { type PoolClient, type Pool, type PoolConfig } from 'pg';

export function poolConfig(connectionString: string | undefined, env: NodeJS.ProcessEnv = process.env): PoolConfig {
  if (!connectionString) throw new Error('DATABASE_URL is required');
  let url: URL;
  try { url = new URL(connectionString); } catch { throw new Error('DATABASE_URL must be a PostgreSQL URL'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('DATABASE_URL must be a PostgreSQL URL');
  const neon = url.hostname.endsWith('.neon.tech');
  const tls = neon || env.DB_SSL === 'true';
  if (tls) {
    // pg otherwise lets URL SSL options overwrite the verified TLS configuration.
    for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert']) url.searchParams.delete(key);
  }
  const maximum = Number(env.DB_POOL_MAX ?? (env.VERCEL === '1' ? 5 : 15));
  if (!Number.isInteger(maximum) || maximum < 2 || maximum > 30) throw new Error('DB_POOL_MAX must be between 2 and 30');
  return { connectionString: url.toString(), max: maximum, min: 1,
    connectionTimeoutMillis: 15000, idleTimeoutMillis: env.VERCEL === '1' ? 5000 : 30000,
    ...(tls ? { ssl: { rejectUnauthorized: true }, enableChannelBinding: true } : {}) };
}
export function createPool(connectionString = process.env.DATABASE_URL): Pool {
  const pool = new pg.Pool(poolConfig(connectionString));
  pool.on('error', () => console.error('An idle PostgreSQL connection was interrupted'));
  return pool;
}
export async function transaction<T>(pool: Pool, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try { await client.query('BEGIN'); const result = await fn(client); await client.query('COMMIT'); return result; }
  catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
export type Database = Pick<Pool, 'query'> | Pick<PoolClient, 'query'>;
