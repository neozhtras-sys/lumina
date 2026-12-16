import { pathToFileURL } from 'node:url';
import { createPool, transaction, type Database } from './db.js';
import type { Pool } from 'pg';
import { schema } from './schema.js';
export async function applyMigrations(db: Database): Promise<void> {
    await db.query('SELECT pg_advisory_xact_lock(84532671)');
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const versions = (await db.query('SELECT version FROM schema_migrations')).rows.map(row=>Number(row.version));
    if (versions.some(version=>version>5)) throw new Error('Database schema is newer than this application');
    if (!versions.includes(1)) await db.query(schema);
    if (!versions.includes(2)) await db.query(`CREATE TABLE IF NOT EXISTS rate_limits (
      namespace text NOT NULL, key_hash text NOT NULL, hits integer NOT NULL CHECK(hits>=0), reset_at timestamptz NOT NULL,
      PRIMARY KEY(namespace,key_hash));
      CREATE INDEX IF NOT EXISTS idx_rate_limits_reset ON rate_limits(reset_at);
      INSERT INTO schema_migrations(version) VALUES(2);`);
    if (!versions.includes(3)) await db.query(`
      ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
      ALTER TABLE users ADD CONSTRAINT users_role_check CHECK(role IN ('student','teacher','admin','superadmin'));
      CREATE UNIQUE INDEX IF NOT EXISTS idx_single_superadmin ON users(role) WHERE role='superadmin';
      INSERT INTO schema_migrations(version) VALUES(3);
    `);
    if (!versions.includes(4)) await db.query(`
      CREATE TABLE video_assets (
        id text PRIMARY KEY, course_id text NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        uploaded_by text NOT NULL REFERENCES users(id), name text NOT NULL, pathname text NOT NULL UNIQUE,
        content_type text NOT NULL, size bigint NOT NULL CHECK(size>0), duration_seconds double precision NOT NULL CHECK(duration_seconds>0 AND duration_seconds<=7200), url text,
        status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','ready')),
        created_at timestamptz NOT NULL DEFAULT now()
      );
      ALTER TABLE lessons ADD COLUMN video_asset_id text REFERENCES video_assets(id);
      CREATE INDEX idx_video_assets_course ON video_assets(course_id);
      CREATE TABLE video_summaries (
        id text PRIMARY KEY, lesson_id text NOT NULL UNIQUE REFERENCES lessons(id) ON DELETE CASCADE,
        requested_by text NOT NULL REFERENCES users(id), status text NOT NULL CHECK(status IN ('uploading','processing','generating','ready','failed')),
        language text NOT NULL CHECK(language IN ('ru','kk')), model text NOT NULL,
        source_url text NOT NULL, source_size bigint, source_type text, source_duration integer NOT NULL,
        upload_url text, upload_offset bigint NOT NULL DEFAULT 0, file_name text, file_uri text,
        markdown text NOT NULL DEFAULT '', chapters jsonb NOT NULL DEFAULT '[]', error text,
        published boolean NOT NULL DEFAULT false, lease_token text, lease_until timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_video_summaries_requester ON video_summaries(requested_by,created_at);
      INSERT INTO schema_migrations(version) VALUES(4);
    `);
    if (!versions.includes(5)) await db.query(`
      ALTER TABLE video_summaries ADD COLUMN transcript text NOT NULL DEFAULT '';
      INSERT INTO schema_migrations(version) VALUES(5);
    `);
}
export async function migrate(pool: Pool): Promise<void> {
  await transaction(pool, applyMigrations);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pool = createPool();
  try { await migrate(pool); console.log('Database migrations complete'); }
  catch { console.error('Database migration failed; check PostgreSQL connection and permissions'); process.exitCode = 1; }
  finally { await pool.end(); }
}
