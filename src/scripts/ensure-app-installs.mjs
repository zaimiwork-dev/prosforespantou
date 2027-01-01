// Creates (if missing) app_installs — the per-install profile the app sends
// once a day after the shopper accepted «στατιστικά χρήσης» (POST
// /api/v1/installs; owner decision 2026-12-13). Safe to re-run.
//
//   node src/scripts/ensure-app-installs.mjs
//
// Not `prisma db push` (it would drop the hand-made trigram search index —
// see ensure-alert-tables.mjs).
import dotenv from 'dotenv';
import pg from 'pg';
import { dbSsl } from '../lib/db-ssl.ts';

dotenv.config({ path: '.env.local' });
dotenv.config();

const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: dbSsl() });
await client.connect();
try {
  await client.query('BEGIN');
  await client.query(`SET LOCAL statement_timeout = '60s'`);
  await client.query(`
    CREATE TABLE IF NOT EXISTS "app_installs" (
      "session_id"   TEXT PRIMARY KEY,
      "platform"     TEXT NOT NULL,
      "os_version"   TEXT,
      "device_brand" TEXT,
      "device_model" TEXT,
      "app_version"  TEXT,
      "locale"       TEXT,
      "text_size"    TEXT,
      "theme"        TEXT,
      "my_chains"    TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
      "only_mine"    BOOLEAN,
      "first_seen_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
      "last_seen_at"  TIMESTAMPTZ NOT NULL
    )`);
  // 2027-01-01: the area of a website visitor who said yes to it (lib/api/install-profile).
  await client.query(`ALTER TABLE "app_installs" ADD COLUMN IF NOT EXISTS "area" TEXT`);
  await client.query(`CREATE INDEX IF NOT EXISTS "app_installs_last_seen_at_idx" ON "app_installs" ("last_seen_at")`);
  await client.query('COMMIT');
  console.log('ok: app_installs in place');
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error('failed, nothing changed:', error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
