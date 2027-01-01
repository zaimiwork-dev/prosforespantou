// Adds (if missing) products.browse_cat / browse_sub / browse_leaf — where a
// product sits in the «Όλα τα προϊόντα» tree (lib/browse-tree.ts, modelled on
// gov.gr «Πόσο Κάνει», owner 2026-12-11). Filled by
// src/scripts/backfill-browse.mts and on every catalogue run. Safe to re-run.
//
//   node src/scripts/ensure-product-browse.mjs
//
// Not `prisma db push` (it would drop the hand-made trigram search index —
// see ensure-alert-tables.mjs). Nullable columns, no default: instant.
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
  await client.query(`ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "browse_cat" TEXT`);
  await client.query(`ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "browse_sub" TEXT`);
  await client.query(`ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "browse_leaf" TEXT`);
  await client.query(`CREATE INDEX IF NOT EXISTS "products_browse_cat_browse_sub_idx" ON "products" ("browse_cat", "browse_sub")`);
  await client.query('COMMIT');
  console.log('ok: products.browse_cat/sub/leaf in place');
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error('failed, nothing changed:', error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
