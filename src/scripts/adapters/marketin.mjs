// Market In adapter (owner 2026-11-23: «market in literally has an online shop»).
//
// Usage:
//   FEED=leaflet node src/scripts/adapters/marketin.mjs   # «ΦΥΛΛΑΔΙΟ ΠΡΟΣΦΟΡΩΝ»
//   FEED=web     node src/scripts/adapters/marketin.mjs   # «WEB ONLY ΠΡΟΣΦΟΡΕΣ»
//   DRY_RUN=1 …                                           # fetch + map, no DB writes
//
// Source: the shop's own offer listings (lib/marketin-api). The shop publishes
// one price per offer — the old price is hidden in its HTML — so these are
// single-price offers (offerType 'mono', no «Αρχική»). The listing gives no
// dates, so the cards say «Σε ισχύ · ελέγχθηκε …» like other date-less feeds.
// Item code = the shop's product id; the daily catalogue run maps every id to
// a product first, so offers link without a name match.
import { ingestOffers, printReport } from '../lib/ingest-offers.mjs';
import { itemPages } from '../lib/item-pages.mjs';
import { fetchText, loadOffers, PACE_MS, readItsPage, saysNoOffers, sleep } from '../lib/marketin-api.mjs';
import { mirrorImages } from '../lib/mirror-images.mjs';
import { askTheirPages, offTheList } from '../lib/off-the-list.mjs';
import { isPhoto, largePhotos } from '../lib/marketin-photos.mjs';
import { ONLINE_ONLY } from '../../lib/sticker.ts';
import { PER_KILO_NOTE, withUnitNote } from '../../lib/offer-unit.ts';

const DRY_RUN = process.env.DRY_RUN === '1';
const FEED = process.env.FEED;
if (FEED !== 'web' && FEED !== 'leaflet') {
  console.error('FEED must be "web" or "leaflet"');
  process.exit(2);
}

async function getItsPage(address) {
  try {
    return await fetchText(address, 2);
  } catch (e) {
    if (/HTTP 4(?:04|10) /.test(e.message)) return null;
    throw e;
  }
}

async function run() {
  console.log(`🛒 Market In adapter — ${FEED}${DRY_RUN ? ' (DRY_RUN)' : ''}`);
  const { items: listed, total, complete, why } = await loadOffers(FEED);
  console.log(`   listing: ${listed.length} of ${total ?? '?'} stated${complete ? '' : ' — INCOMPLETE'}`);

  // The shop itself says the web-only list is empty, as it often is: that is «no
  // offers today», not a broken scrape. Switch off yesterday's ones (soft delete)
  // instead of reporting a failure. An empty leaflet goes on to the pipeline, which
  // ends nothing and says so.
  if (saysNoOffers(FEED, { total, items: listed })) {
    // One empty answer can be a hiccup, and it would end every offer of this feed.
    await new Promise((done) => { setTimeout(done, 20_000); });
    if (!saysNoOffers(FEED, await loadOffers(FEED))) throw new Error('the shop said «no offers», then listed some: nothing changed, run it again');
    if (DRY_RUN) { console.log('   the shop lists no offers here today (DRY_RUN — nothing changed)'); return; }
    const { default: prisma } = await import('../../lib/prisma.ts');
    const r = await prisma.discount.updateMany({
      where: { supermarket: 'marketin', source: FEED, isActive: true },
      data: { isActive: false },
    });
    console.log(`   the shop lists no offers here today — ${r.count} earlier ones switched off`);
    await prisma.$disconnect();
    return;
  }

  // The 800×800 photo instead of the listing's thumbnail: a page is read only for
  // the day's new offers.
  const { default: prisma } = await import('../../lib/prisma.ts');
  const photos = await largePhotos(prisma, listed);
  console.log(`   photos: ${photos.reused} reused, ${photos.read} product pages read, ${photos.failed} failed (thumbnail kept)`);

  const sticker = FEED === 'web' ? ONLINE_ONLY : null;
  const items = listed.map((it) => ({
    name: it.name,
    price: it.price,
    originalPrice: null,
    chainItemcode: it.id,
    category: it.department ?? 'Άλλο',
    imageUrl: it.imageUrl,
    description: it.perKilo ? withUnitNote(sticker, PER_KILO_NOTE) : sticker,
    offerType: FEED === 'web' ? 'online' : 'mono',
  }));
  // An offer of ours the list no longer has: with a few pieces left, or none, the item leaves
  // every list and its own page keeps the offer (../lib/off-the-list).
  const pages = await itemPages('marketin', listed.map((it) => [it.id, it.url]), { dryRun: DRY_RUN });
  const rows = complete ? await offTheList(prisma, { chain: 'marketin', source: FEED, listed: new Set(items.map((it) => it.chainItemcode)) }) : [];
  const soldOut = await askTheirPages(rows, { addressOf: pages.addressOf, getPage: getItsPage, read: readItsPage, wait: () => sleep(PACE_MS) });
  items.push(...soldOut.items);
  // Our own copy: the store's photos weigh 65 KB and wait for its server. Tomorrow's run finds ours on the
  // offer (largePhotos). A photo the store changes under the same address stays the old one here.
  const mirror = DRY_RUN ? { warnings: [] } : await mirrorImages({ chain: 'marketin', items, match: isPhoto, paceMs: PACE_MS, maxNew: 500 });
  const report = await ingestOffers({
    chain: 'marketin',
    source: FEED,
    items,
    dryRun: DRY_RUN,
    partial: !complete,
    siteTotal: total ?? null,
    extraWarnings: [...why, ...pages.warnings, ...soldOut.warnings, ...mirror.warnings],
  });
  printReport(report);
  process.exit(report.healthOk || DRY_RUN ? 0 : 1);
}

run().catch((e) => { console.error(`❌ ${e.stack || e.message}`); process.exit(1); });
