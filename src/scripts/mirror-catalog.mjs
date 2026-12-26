// Copies the photos of the products («Όλα τα προϊόντα») into our own storage.
//
// The importers copy the photos of OFFERS; this does products.image_url. A store's
// server may change its addresses, refuse phones or close (Κρητικός did), and what
// its list links is often a 200 px picture where our copy has 800. Runs after each
// store's catalogue run, which leaves the store's address on the product
// (lib/product-photos.mjs): scrape-chains.yml, for Σκλαβενίτης scripts/windows. A
// photo that an offer brought already is found there and costs nothing.
//
// Products on a shelf come first; the rest follow over the next nights. An address
// the server itself says is gone (404) is taken off the product, so that the next
// store that sells it can give its own photo.
//
//   CHAIN=mymarket node src/scripts/mirror-catalog.mjs
//   CHAIN=masoutis,kritikos,wolt …           # one after the other, one budget
//   CHAIN=kritikos DRY_RUN=1 …               # says what it would copy, does nothing
//   MIRROR_MAX_NEW=2500 MAX_MINUTES=30 QUERY_LIMIT=4000 MIRROR_CONCURRENCY=3 …
//
// dotenv first (ESM hoist trap — DB import comes later).
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

const DRY_RUN = process.env.DRY_RUN === '1';
const CHAINS = (process.env.CHAIN || '').toLowerCase().split(',').map((c) => c.trim()).filter(Boolean);
const MIRROR_MAX_NEW = parseInt(process.env.MIRROR_MAX_NEW || '1500', 10);
const QUERY_LIMIT = parseInt(process.env.QUERY_LIMIT || '3000', 10);
const MAX_MINUTES = parseFloat(process.env.MAX_MINUTES || '30');
const STEP = 250; // saved after each step: a run that is cut short loses no more

// As the offers importer asks for them.
const HEADERS = {
  ab: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
    Accept: 'image/avif,image/webp,image/png,image/*,*/*;q=0.8',
    'Accept-Language': 'el-GR,el;q=0.9',
    Referer: 'https://www.ab.gr/',
  },
};

const isGone = (status) => status === 404 || status === 410;
async function saysGone(url, headers) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(10000) }).catch(() => null);
  await res?.body?.cancel();
  return Boolean(res) && isGone(res.status);
}

async function run() {
  const { PHOTO_HOSTS, photoSource } = await import('../lib/chain-images.ts');
  if (CHAINS.length === 0 || CHAINS.some((c) => !PHOTO_HOSTS[c])) {
    console.error(`Set CHAIN to one or more of: ${Object.keys(PHOTO_HOSTS).join(', ')}`);
    process.exit(1);
  }
  const { installProxyFromEnv } = await import('./lib/proxy-fetch.mjs');
  const { mirrorImages } = await import('./lib/mirror-images.mjs');
  const { savePhotos } = await import('./lib/product-photos.mjs');
  const { withDbRetry } = await import('./lib/ingest-offers.mjs');
  const { default: prisma } = await import('../lib/prisma.ts');
  installProxyFromEnv(); // no-op without PROXY_URL

  const until = Date.now() + MAX_MINUTES * 60000;
  let budget = MIRROR_MAX_NEW;
  for (const chain of CHAINS) {
    // Not on a merged record (nobody sees it), nor a thumbnail: its product's page
    // has the photo (marketin-catalog.mjs).
    const products = await prisma.$queryRawUnsafe(
      `SELECT id::text, image_url AS was, browse_cat IS NOT NULL AS shelf FROM products
        WHERE merged_into IS NULL AND image_url LIKE ANY ($1::text[])
          AND image_url NOT LIKE '%/storage/v1/object/public/chain-images/%' AND image_url NOT LIKE '%/Images/Products/Thumbs/%'
        ORDER BY browse_cat IS NULL, id LIMIT $2::int`,
      PHOTO_HOSTS[chain].map((h) => `%${h}%`), QUERY_LIMIT);
    console.log(`🖼️  product photos — ${chain}: ${products.length}${products.length === QUERY_LIMIT ? ' or more' : ''} on that server, ${products.filter((p) => p.shelf).length} of them on a shelf${DRY_RUN ? ' (DRY_RUN)' : ''}`);
    if (DRY_RUN) {
      for (const p of products.slice(0, 3)) console.log(`   ${photoSource(p.was)}`);
      continue;
    }

    const headers = HEADERS[chain] ?? {};
    const sum = { copied: 0, there: 0, failed: 0, gone: 0, saved: 0 };
    for (let i = 0; i < products.length && Date.now() < until; i += STEP) {
      const items = products.slice(i, i + STEP).map((p) => ({ id: p.id, was: p.was, imageUrl: p.was }));
      // Mostly new photos, a few at a time: the list of stored ones would not help.
      const r = await mirrorImages({ chain, items, match: () => true, headers, until, rewrite: photoSource, maxNew: budget, listFrom: Infinity });
      if (!r.enabled) throw new Error(r.warnings.join(' '));
      budget -= r.mirrored + r.failed;
      sum.copied += r.mirrored;
      sum.there += r.reused;
      sum.failed += r.failed;
      const plan = items.filter((it) => it.imageUrl !== it.was).map((it) => ({ id: it.id, was: it.was, url: it.imageUrl }));
      for (const { item, status } of r.refused) {
        // The big one may be missing while the address itself still answers.
        if (isGone(status) && await saysGone(item.was, headers)) { plan.push({ id: item.id, was: item.was, url: null }); sum.gone++; }
      }
      sum.saved += await savePhotos(prisma, plan, withDbRetry);
    }
    console.log(`🏁 product photos — ${chain}: ${sum.copied} copied, ${sum.there} were there, ${sum.failed} failed (${sum.gone} gone from that server) → ${sum.saved} products saved`);
  }
  await prisma.$disconnect();
}

run().catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
