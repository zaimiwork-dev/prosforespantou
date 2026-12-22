// Build the file every web server reads before its first search, and put it in
// our storage (src/lib/search-index-file.ts). Reads the database, changes
// nothing in it. Runs in scrape-chains.yml after the night's product links and
// after the last imports of the morning.
//
// Usage: node src/scripts/build-search-index.mjs        → uploads
//        OUT=file.bin node src/scripts/build-search-index.mjs → only writes that file
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local', quiet: true });
import { writeFileSync } from 'node:fs';
import { makeR2Backend } from './lib/r2-storage.mjs';
const { default: prisma } = await import('../lib/prisma.ts');
const { INDEX_FILE, openIndex, readIndexRows, sealIndex } = await import('../lib/search-index-file.ts');

// Far below any real catalogue (66,658 on 2026-12-22): a file with less would
// hide products from every search.
const MIN_ROWS = 40_000;

const secret = process.env.CRON_SECRET;
if (!secret) throw new Error('CRON_SECRET not set: the site could not open the file');
const rows = await readIndexRows(prisma);
if (rows.length < MIN_ROWS) throw new Error(`only ${rows.length} products read, file not replaced`);
const file = sealIndex(rows, secret);
if (openIndex(file, secret).rows.length !== rows.length) throw new Error('the file does not open again, not uploaded');
const size = `${rows.length} products, ${(file.length / 1e6).toFixed(1)} MB`;

if (process.env.OUT) {
  writeFileSync(process.env.OUT, file);
  console.log(`search index: ${size} → ${process.env.OUT}`);
} else {
  const storage = makeR2Backend();
  if (!storage) throw new Error('R2_* not set');
  await storage.upload(INDEX_FILE, file, 'application/octet-stream');
  const stored = await storage.download(INDEX_FILE);
  if (!stored.bytes.equals(file)) throw new Error('the stored file differs from the one sent');
  console.log(`search index: ${size}, uploaded`);
}
process.exit(0);
