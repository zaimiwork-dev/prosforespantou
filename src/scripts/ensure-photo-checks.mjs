// Creates (if missing) photo_checks: the items whose own store photos we have
// read for a barcode, and what was read (model PhotoCheck in
// prisma/schema.prisma; src/scripts/mymarket-photo-barcodes.mjs). GitHub keeps
// no files between runs, so the memory is a table. Safe to run again.
//
//   node src/scripts/ensure-photo-checks.mjs
//   APPLY=1 node src/scripts/lock-public-api.mjs    # after it, always (AGENTS.md rule 8)
//
// The DDL is what `prisma migrate diff --from-empty --to-schema` prints for the model.
import dotenv from 'dotenv';
import pg from 'pg';
import { dbSsl } from '../lib/db-ssl.ts';

dotenv.config({ path: '.env.local', quiet: true });
dotenv.config({ quiet: true });

const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: dbSsl() });
await client.connect();
try {
  await client.query('BEGIN');
  await client.query(`SET LOCAL statement_timeout = '30s'`);
  await client.query(`CREATE TABLE IF NOT EXISTS "photo_checks" (
    "chain" TEXT NOT NULL,
    "chain_itemcode" TEXT NOT NULL,
    "photos" JSONB NOT NULL,
    "checked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "photo_checks_pkey" PRIMARY KEY ("chain","chain_itemcode")
  )`);
  if (process.env.DRY_RUN === '1') throw new Error('DRY_RUN: rolled back on purpose');
  await client.query('COMMIT');
  console.log('ok: photo_checks in place');
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error('nothing changed:', error.message);
  process.exitCode = process.env.DRY_RUN === '1' ? 0 : 1;
} finally {
  const cols = await client.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'photo_checks'`);
  console.log(`columns: ${cols.rows[0].n}`);
  await client.end();
}
