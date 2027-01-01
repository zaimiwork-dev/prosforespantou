// Market In full catalogue → Products + regular shelf prices (daily).
// Walks every department of www.market-in.gr (lib/marketin-api). The shop has
// no barcodes, so each item becomes a product by its own item code; the
// nightly cross-store linker (item_links step) then links it to the same
// product at the other stores by name.
//
// An item that is in today's offer listings shows its OFFER price in the
// catalogue too (the shop publishes one price), so it is mapped but gets no
// shelf-price snapshot (baseline:false) — its regular price arrives on a later
// run, once the offer ends.
//
//   node src/scripts/marketin-catalog.mjs
//   DRY_RUN=1 node src/scripts/marketin-catalog.mjs
//   PHOTO_PAGES=600                          # product pages read for a large photo
//   MARKETIN_CACHE=/tmp/marketin-walk.json   # reuse one walk
//
// dotenv first (ESM hoist trap) — ingestCatalog imports prisma itself.
import dotenv from 'dotenv';
import { PER_KILO_NOTE } from '../lib/offer-unit.ts';

dotenv.config({ path: '.env.local' });
dotenv.config();

const DRY_RUN = process.env.DRY_RUN === '1';
const PHOTO_PAGES = parseInt(process.env.PHOTO_PAGES || '600', 10);

async function run() {
  const { ingestCatalog } = await import('./lib/ingest-catalog.mjs');
  const { loadCatalog, loadOffers, aisleSlug, shortBeyondTolerance } = await import('./lib/marketin-api.mjs');
  console.log(`🗂️ Market In catalogue${DRY_RUN ? ' (DRY_RUN)' : ''}`);
  const { items: listed, stated, partial } = await loadCatalog({ cachePath: process.env.MARKETIN_CACHE });
  const onOffer = new Set();
  // The shop prints one price: with half of an offer list unread, that of the other
  // half would be kept as the regular one. Then no price of tonight is.
  const unread = [];
  for (const feed of ['leaflet', 'web']) {
    const r = await loadOffers(feed);
    for (const it of r.items) onOffer.add(it.id);
    if (shortBeyondTolerance(r.items.length, r.total)) unread.push(`${feed} offers: ${r.items.length} of ${r.total} read; no regular price was taken tonight`);
  }
  // 3,360 products on the shelves showed the list's thumbnail or nothing on
  // 2026-12-24: some hundreds a night, until none is left.
  const { default: prisma } = await import('../lib/prisma.ts');
  const { largePhotos, wantPhotos } = await import('./lib/marketin-photos.mjs');
  const want = await wantPhotos(prisma);
  const photos = await largePhotos(prisma, listed.filter((it) => want.has(it.id)), { maxPages: DRY_RUN ? 0 : PHOTO_PAGES });
  console.log(`   large photos: ${photos.reused} from offers, ${photos.read} product pages read, ${photos.failed} failed, ${photos.left} left for the next nights`);

  const items = listed.map((it) => ({
    chainItemcode: it.id,
    name: it.name,
    price: it.price,
    imageUrl: it.imageUrl,
    brand: it.brand,
    aisle: aisleSlug(it.url),
    baseline: !unread.length && !onOffer.has(it.id),
    ...(it.perKilo && { unitInfo: PER_KILO_NOTE, unitStated: true }),
  }));
  console.log(`   ${items.length} items (departments state ${stated}), ${onOffer.size} on offer today`);
  const warnings = [...unread, ...(partial ? [`partial walk: a department listed fewer items than it states (${items.length} vs ${stated})`] : [])];
  const report = await ingestCatalog({ chain: 'marketin', items, dryRun: DRY_RUN, extraWarnings: warnings });
  console.log(`\nDone — created=${report.created} existing=${report.existing} snapshots=${report.snapshots} err=${report.errors}`);
  process.exit(report.healthOk || DRY_RUN ? 0 : 1);
}

run().catch((e) => { console.error(`❌ ${e.stack || e.message}`); process.exit(1); });
