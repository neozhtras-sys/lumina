import { createHash } from 'node:crypto';
import type { Store, Options } from 'express-rate-limit';
import type { Pool } from 'pg';

// Shared across function instances; only a digest of the IP key is stored.
export class PostgresRateLimitStore implements Store {
  localKeys = false;
  private windowMs = 900000;
  constructor(private pool: Pool, public prefix: string) {}
  init(options: Options) { this.windowMs = options.windowMs; }
  private key(value: string) { return createHash('sha256').update(value).digest('hex'); }
  async increment(key: string) {
    const result = await this.pool.query(`INSERT INTO rate_limits(namespace,key_hash,hits,reset_at)
      VALUES($1,$2,1,now()+$3::int*interval '1 millisecond')
      ON CONFLICT(namespace,key_hash) DO UPDATE SET
        hits=CASE WHEN rate_limits.reset_at<=now() THEN 1 ELSE rate_limits.hits+1 END,
        reset_at=CASE WHEN rate_limits.reset_at<=now() THEN EXCLUDED.reset_at ELSE rate_limits.reset_at END
      RETURNING hits,reset_at`, [this.prefix,this.key(key),this.windowMs]);
    return { totalHits: result.rows[0].hits as number, resetTime: result.rows[0].reset_at as Date };
  }
  async decrement(key: string) { await this.pool.query('UPDATE rate_limits SET hits=greatest(hits-1,0) WHERE namespace=$1 AND key_hash=$2',[this.prefix,this.key(key)]); }
  async resetKey(key: string) { await this.pool.query('DELETE FROM rate_limits WHERE namespace=$1 AND key_hash=$2',[this.prefix,this.key(key)]); }
}
