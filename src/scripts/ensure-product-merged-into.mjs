// Adds (if missing) products.merged_into — the Product a record was folded
// into when all its store items moved onto the Product carrying their
// universal GTIN (scripts/fold-onto-gtin.mjs, owner 2026-12-06: «we need a
// universal one so we can make a good comparison … products are not all over
// the place»). Safe to run again at any time.
//
//   node src/scripts/ensure-product-merged-into.mjs
//
// Not `prisma db push` (it would drop the hand-made trigram search index —
// see ensure-alert-tables.mjs). Nullable column, no default: instant, no
// table rewrite.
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
  await client.query(`ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "merged_into" UUID`);
  await client.query('COMMIT');
  console.log('ok: products.merged_into in place');
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error('failed, nothing changed:', error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
