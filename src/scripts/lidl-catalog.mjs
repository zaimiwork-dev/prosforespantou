// Lidl Hellas catalog scraper — FULL assortment from the e-shop search API.
//
// This is the "everything" track: every product lidl-hellas.gr lists, priced,
// with its own packaging photo — discounted AND full-price. On-offer items also
// get a Discount row (with a badge) via adapters/lidl.mjs; everything else shows
// in full-catalog mode with no discount badge, exactly like the other chains.
//
// Shared discovery + pagination lives in ./lib/lidl-eshop.mjs. We previously
// scraped the HTML category pages with ?offset=N, but the server silently caps
// that at ~one page under load (a soft bot-defence), so the catalog only ever
// saw ~150 of the real assortment. The JSON search API honours offset/fetchsize
// and reports numFound, so we now page it to completion.
//
// SKU-keyed by productId: the grid has no GTIN. A product's own page often states
// one, and lib/lidl-codes reads each page once. It goes to item_barcodes, from where
// the night's fold moves the item with its offers and price history; only a product
// new to us is filed by it at once.
//
// baseline=false unless Lidl's ordinary price is known now (lib/lidl-reading
// shelfPriceNow): a promotion's price is NOT recorded as a 'normal' shelf price,
// before, during or after its days (the offers track captures it as
// mono/strikethrough instead).
//
// Usage: node src/scripts/lidl-catalog.mjs  [DRY_RUN=1 | LIMIT=N | LIDL_CATS=a,b]
//
// dotenv first (ESM hoist trap — DB import comes later via ingest-catalog).
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

import { ingestCatalog } from './lib/ingest-catalog.mjs';
import { mirrorImages } from './lib/mirror-images.mjs';
import { discoverCategoryNumbers, scrapeAllProducts, productId, productPhoto, productTitle } from './lib/lidl-eshop.mjs';
import { nameWithPack, packOf } from './lib/lidl-pack.mjs';
import { loadPagesRead, readPageCodes, savePageCodes } from './lib/lidl-codes.mjs';
import { lidlAisle } from './lib/lidl-aisle.mjs';
import { athensToday } from './lib/athens-dates.mjs';
import { anyPrice, shelfPriceNow } from './lib/lidl-reading.mjs';

const DRY_RUN = process.env.DRY_RUN === '1';
const LIMIT = process.env.LIMIT ? parseInt(process.env.LIMIT, 10) : Infinity;
const PACE_MS = parseInt(process.env.PACE_MS || '500', 10);
const CATS_ENV = (process.env.LIDL_CATS || '').split(',').map((s) => s.trim()).filter(Boolean);

function toCatalogItem(p, now) {
  const shelf = shelfPriceNow(p, now);
  const price = anyPrice(p, now);
  const name = productTitle(p);
  const id = productId(p);
  if (!id || !name || !price) return null;
  const pack = packOf(price);
  return {
    chainItemcode: String(id),
    name: nameWithPack(name, pack),
    price: shelf ?? price.price,
    imageUrl: productPhoto(p),
    // The size changes from week to week («XXL»): the product's record follows it.
    unitInfo: pack,
    unitStated: Boolean(pack),
    barcode: null,
    baseline: shelf !== null,
    aisle: lidlAisle(p),
  };
}

// Never stops the catalogue: without the pages it is as complete as it was before.
async function addPageBarcodes(items, byId, now) {
  try {
    const { default: prisma } = await import('../lib/prisma.ts');
    const itemOf = new Map(items.map((it) => [it.chainItemcode, it]));
    const pages = await readPageCodes(items.map((it) => byId.get(it.chainItemcode)), await loadPagesRead(prisma), athensToday(now), DRY_RUN ? { max: 20 } : {});
    const { due, read, one, several, none, failed, stopped } = pages.stats;
    console.log(`   product pages: ${read} of ${due} read; one barcode on ${one}, several on ${several}, none on ${none}, failed ${failed}${stopped ? ` — ⚠️ stopped after five failures (${stopped})` : ''}`);
    const known = new Set((await prisma.chainProductMapping.findMany({
      where: { supermarket: 'lidl', chainItemcode: { in: [...pages.found.keys()] } }, select: { chainItemcode: true },
    })).map((m) => m.chainItemcode));
    for (const [id, barcode] of pages.found) if (!known.has(id)) itemOf.get(id).barcode = barcode;
    if (!DRY_RUN) await savePageCodes(prisma, pages, (id) => itemOf.get(id).name);
  } catch (e) {
    console.log(`   ⚠️ product pages not read: ${e.message}`);
  }
}

async function run() {
  console.log(`🛒 Lidl catalog scraper (full e-shop assortment)${DRY_RUN ? ' — DRY_RUN' : ''}`);
  const now = new Date();
  const cats = await discoverCategoryNumbers(CATS_ENV);
  console.log(`   ${cats.length} category numbers to probe (empties skipped)`);

  const items = [];
  const { byId, stats } = await scrapeAllProducts({
    cats,
    pace: PACE_MS,
    onProduct: (p) => { const it = toCatalogItem(p, now); if (it) items.push(it); },
  });

  let finalItems = items;
  if (finalItems.length > LIMIT) finalItems = finalItems.slice(0, LIMIT);
  const onOffer = finalItems.filter((it) => it.baseline === false).length;
  console.log(`   ${stats.catsWithProducts} categories had products, ${stats.unique} unique products`);
  console.log(`   ${finalItems.length} catalog products ready (${onOffer} on offer, ${finalItems.length - onOffer} full-price)`);
  const extraWarnings = [];
  if (stats.throttledCats || stats.incompleteCats) {
    extraWarnings.push(`Lidl API throttled: ${stats.throttledCats} categories unreadable, ${stats.incompleteCats} cut short — partial catalog, re-run later.`);
    console.log(`   ⚠️ ${extraWarnings[0]}`);
  }

  // Self-host catalog images on the Supabase mirror (small assortment → inline is
  // fine; no timeout risk) so Lidl photos survive a schwarz CDN rotation/block.
  if (!DRY_RUN) {
    await mirrorImages({
      chain: 'lidl', items: finalItems,
      match: (u) => u.includes('assets.schwarz') || u.includes('lidl-hellas.gr'),
      maxNew: 600, paceMs: 60,
    });
  }

  await addPageBarcodes(finalItems, byId, now);

  const report = await ingestCatalog({ chain: 'lidl', items: finalItems, dryRun: DRY_RUN, extraWarnings });
  console.log(`\n✅ Lidl catalog — created=${report.created} existing=${report.existing} mapped=${report.mapped} snapshots=${report.snapshots} err=${report.errors} (of ${report.total})`);
  // A run that Lidl cut short must look like one: GitHub and the alarm read this code.
  process.exit(report.healthOk || DRY_RUN || Number.isFinite(LIMIT) ? 0 : 1);
}

run().catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
