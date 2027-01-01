// Creates (if missing) barcode_lookups — every barcode we have asked a store's
// own site search about (model BarcodeLookup in prisma/schema.prisma; owner
// 2026-12-06: «we need a way to register all of our items in barcodes»).
// Safe to run again at any time.
//
//   node src/scripts/ensure-barcode-lookups.mjs
//
// Not `prisma db push`, for the reason in ensure-alert-tables.mjs (db push
// would drop the hand-made trigram search index). The DDL is what
// `prisma migrate diff --from-empty --to-schema prisma/schema.prisma` prints
// for this model, so a later db push sees no change.
import dotenv from 'dotenv';
import pg from 'pg';
import { dbSsl } from '../lib/db-ssl.ts';

dotenv.config({ path: '.env.local' });
dotenv.config();

const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: dbSsl() });
await client.connect();
try {
  await client.query('BEGIN');
  await client.query(`SET LOCAL statement_timeout = '30s'`);
  await client.query(`CREATE TABLE IF NOT EXISTS "barcode_lookups" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "chain" TEXT NOT NULL,
    "barcode" TEXT NOT NULL,
    "chain_itemcode" TEXT,
    "name" TEXT,
    "results" INTEGER NOT NULL DEFAULT 0,
    "checked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "barcode_lookups_pkey" PRIMARY KEY ("id")
  )`);
  await client.query(`CREATE INDEX IF NOT EXISTS "barcode_lookups_chain_checked_at_idx" ON "barcode_lookups"("chain", "checked_at")`);
  await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "barcode_lookups_chain_barcode_key" ON "barcode_lookups"("chain", "barcode")`);
  await client.query('COMMIT');
  console.log('ok: barcode_lookups in place');
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error('failed, nothing changed:', error.message);
  process.exitCode = 1;
} finally {
  const cols = await client.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'barcode_lookups'`);
  const idx = await client.query(`SELECT count(*)::int AS n FROM pg_indexes WHERE tablename = 'barcode_lookups'`);
  console.log(`columns: ${cols.rows[0].n}, indexes: ${idx.rows[0].n}`);
  await client.end();
}
