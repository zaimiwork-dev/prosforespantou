// Adds (if missing) chain_product_mappings.aisle — the aisle the store itself
// keeps the item in (lib/item-aisles.mjs writes it on every catalogue run,
// scripts/backfill-browse.mts reads it). Safe to re-run.
//
//   node src/scripts/ensure-item-aisles.mjs
//
// Not `prisma db push` (see ensure-alert-tables.mjs). Nullable, no default: instant.
import dotenv from 'dotenv';
import pg from 'pg';
import { dbSsl } from '../lib/db-ssl.ts';

dotenv.config({ path: '.env.local' });
dotenv.config();

const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: dbSsl() });
await client.connect();
try {
  await client.query('BEGIN');
  await client.query(`SET LOCAL lock_timeout = '10s'`);
  await client.query(`SET LOCAL statement_timeout = '60s'`);
  await client.query(`ALTER TABLE "chain_product_mappings" ADD COLUMN IF NOT EXISTS "aisle" TEXT`);
  await client.query('COMMIT');
  console.log('ok: chain_product_mappings.aisle in place');
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error('failed, nothing changed:', error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
