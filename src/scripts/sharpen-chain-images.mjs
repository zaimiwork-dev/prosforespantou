// Backfill: stored store pictures → the sharpest size the store serves
// (lib/chain-images sharpChainImage; owner 2026-12-03 «the icons are super
// blurry»). New rows get it from the scrapers; this rewrites the rows already
// saved. Dry run unless APPLY=1. Checks a sample of the new URLs first and
// refuses if any of them is not an image.
//
//   node src/scripts/sharpen-chain-images.mjs            # count + sample check
//   APPLY=1 node src/scripts/sharpen-chain-images.mjs    # rewrite
//
// dotenv first (ESM hoist trap).
import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });
dotenv.config();

const APPLY = process.env.APPLY === '1';
const SAMPLE = 25;
// Tables with a store picture URL (Product rows hold mirrored or Wolt pictures).
const TABLES = ['discounts', 'products', 'pending_matches'];
const LIKE = 'https://s1.sklavenitis.gr/images/Product/%';

const { default: prisma } = await import('../lib/prisma.ts');
const { sharpChainImage } = await import('../lib/chain-images.ts');
try {
  let total = 0;
  for (const t of TABLES) {
    const [{ n }] = await prisma.$queryRawUnsafe(`SELECT count(*)::int n FROM ${t} WHERE image_url LIKE $1`, LIKE);
    console.log(`   ${t}: ${n} Σκλαβενίτης 180 px pictures`);
    total += n;
  }
  if (total === 0) { console.log('🏁 nothing to do'); process.exit(0); }

  const sample = await prisma.$queryRawUnsafe(`SELECT image_url FROM discounts WHERE image_url LIKE $1 ORDER BY random() LIMIT ${SAMPLE}`, LIKE);
  let ok = 0;
  for (const { image_url: u } of sample) {
    const r = await fetch(sharpChainImage(u));
    const type = r.headers.get('content-type') ?? '';
    await r.arrayBuffer();
    if (r.ok && type.startsWith('image/')) ok++;
    else console.log(`     ✗ ${r.status} ${type} ${sharpChainImage(u)}`);
  }
  console.log(`   sample: ${ok}/${sample.length} sharp pictures load`);
  if (ok < sample.length) throw new Error('some sharp pictures do not load — not rewriting');

  if (APPLY) {
    for (const t of TABLES) {
      const n = await prisma.$executeRawUnsafe(
        `UPDATE ${t} SET image_url = replace(image_url, '/images/Product/', '/images/ProductDetail/') WHERE image_url LIKE $1`, LIKE);
      console.log(`   ${t}: rewrote ${n}`);
    }
  }
  console.log(`🏁 sharpen chain images${APPLY ? '' : ' (dry run — APPLY=1 to rewrite)'}`);
} finally {
  await prisma.$disconnect();
}
