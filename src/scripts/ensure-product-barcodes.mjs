// Creates (if missing) product_barcodes — a product's other universal GTINs
// (model ProductBarcode in prisma/schema.prisma; owner 2026-12-07: «yes do the
// barcode aliases»). Safe to run again at any time.
//
//   node src/scripts/ensure-product-barcodes.mjs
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
  await client.query(`CREATE TABLE IF NOT EXISTS "product_barcodes" (
    "barcode" TEXT NOT NULL,
    "product_id" UUID NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'alias',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "product_barcodes_pkey" PRIMARY KEY ("barcode")
  )`);
  await client.query(`CREATE INDEX IF NOT EXISTS "product_barcodes_product_id_idx" ON "product_barcodes"("product_id")`);
  const fk = await client.query(`SELECT 1 FROM pg_constraint WHERE conname = 'product_barcodes_product_id_fkey'`);
  if (fk.rowCount === 0) {
    await client.query(`ALTER TABLE "product_barcodes" ADD CONSTRAINT "product_barcodes_product_id_fkey"
      FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE`);
  }
  await client.query('COMMIT');
  console.log('ok: product_barcodes in place');
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error('failed, nothing changed:', error.message);
  process.exitCode = 1;
} finally {
  const cols = await client.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'product_barcodes'`);
  const idx = await client.query(`SELECT count(*)::int AS n FROM pg_indexes WHERE tablename = 'product_barcodes'`);
  console.log(`columns: ${cols.rows[0].n}, indexes: ${idx.rows[0].n}`);
  await client.end();
}
