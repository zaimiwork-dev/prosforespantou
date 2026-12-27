// My Market FULL-CATALOG scraper.
//
// Uses mymarket.gr's category sitemap, not the /offers listing. The offers
// listing is no longer a reliable full-catalog baseline because it is heavily
// offer-first and currently yields only a tiny number of normal shelf prices.
//
// This crawler:
//   1. GETs /sitemap/categories-tree and keeps the top product departments.
//   2. Paginates every department page to completion.
//   3. Feeds every product card to ingestCatalog keyed by My Market's variant
//      SKU. Non-offer cards write kind='normal' shelf-price baselines; current
//      offer cards give the regular price the store prints beside the offer, or
//      no baseline when it prints none.
//
// Usage:
//   node src/scripts/mymarket-catalog.mjs
//   DRY_RUN=1 ...                  # no DB writes
//   LIMIT=200 ...                  # smoke test
//   MAX_CATEGORIES=2 ...           # category smoke test
//   MAX_PAGES_PER_CATEGORY=5 ...   # cap per category
//   PACE_MS=1200 JITTER_MS=600 ... # safe autonomous pacing
//   PROXY_URL=... ...              # route via proxy if ever IP-blocked

import 'dotenv/config';
import fs from 'node:fs';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

import { ingestCatalog } from './lib/ingest-catalog.mjs';
import { parseMyMarketCards } from './lib/mymarket-cards.mjs';
import { absoluteUrl, walkDepartments } from './lib/mymarket-departments.mjs';
import { PER_KILO_NOTE } from '../lib/offer-unit.ts';
import { installProxyFromEnv } from './lib/proxy-fetch.mjs';
import { envInt } from './lib/polite-http.mjs';

const DRY_RUN = process.env.DRY_RUN === '1';
const LIMIT = process.env.LIMIT ? parseInt(process.env.LIMIT, 10) : Infinity;
const MAX_CATEGORIES = process.env.MAX_CATEGORIES ? parseInt(process.env.MAX_CATEGORIES, 10) : Infinity;
const MAX_PAGES_PER_CATEGORY = envInt('MAX_PAGES_PER_CATEGORY', 120);
const PACE_MS = envInt('PACE_MS', 1200);
const JITTER_MS = envInt('JITTER_MS', 600);

// The shelf price: a card not on offer gives it directly; an offer card gives
// it when the store prints its regular price («Βασική τιμή»). An offer card
// without one keeps its Product + SKU mapping but writes no baseline, so a
// promo price is never recorded as the normal price. Food by weight is per
// kilo, as the store prints it (lib/mymarket-cards).
function extractCatalogItems(html, category) {
  return parseMyMarketCards(html).map((c) => {
    const normal = c.onOffer ? c.basePrice : c.price;
    return {
      chainItemcode: c.sku,
      name: c.name,
      price: normal ?? c.price,
      brand: c.brand,
      unitInfo: c.perKilo ? PER_KILO_NOTE : c.pack,
      unitStated: Boolean(c.perKilo || c.pack),
      imageUrl: absoluteUrl(c.imageUrl),
      url: absoluteUrl(c.url),
      category: category.name,
      aisle: [category.name, c.category].filter(Boolean).join(' > '),
      baseline: normal != null,
    };
  });
}

function upsertCatalogItem(byCode, item) {
  const existing = byCode.get(item.chainItemcode);
  if (!existing) {
    byCode.set(item.chainItemcode, item);
    return true;
  }

  // If a duplicate appears both as normal and on-offer, keep the safer
  // on-offer version so we do not write the promo price as a normal baseline.
  if (existing.baseline !== false && item.baseline === false) {
    byCode.set(item.chainItemcode, item);
  }
  return false;
}

async function run() {
  console.log(`My Market CATALOG scraper${DRY_RUN ? ' (DRY_RUN)' : ''}`);
  console.log(`   pace: ${PACE_MS}ms + jitter ${JITTER_MS}ms; max pages/category: ${MAX_PAGES_PER_CATEGORY}`);
  installProxyFromEnv();

  const extraWarnings = [];
  if (Number.isFinite(LIMIT)) extraWarnings.push(`LIMIT=${LIMIT} active; catalog run is intentionally partial.`);
  if (Number.isFinite(MAX_CATEGORIES)) extraWarnings.push(`MAX_CATEGORIES=${MAX_CATEGORIES} active; catalog run is intentionally partial.`);

  const byCode = new Map();
  const { problems } = await walkDepartments({
    maxDepartments: MAX_CATEGORIES,
    maxPages: MAX_PAGES_PER_CATEGORY,
    onPage: ({ html, department, index, count, page, pages }) => {
      const cards = extractCatalogItems(html, department);
      let added = 0;
      for (const card of cards) if (upsertCatalogItem(byCode, card)) added++;
      process.stdout.write(`\r   category ${index}/${count} page ${page}/${pages} - +${added}, unique ${byCode.size}      `);
      return byCode.size >= LIMIT ? 'stop' : cards.length;
    },
  });
  console.log('');
  extraWarnings.push(...problems.map((p) => `${p} Partial catalog.`));

  let items = [...byCode.values()];
  if (items.length > LIMIT) items = items.slice(0, LIMIT);
  const baselineItems = items.filter((it) => it.baseline !== false).length;
  const promoItems = items.length - baselineItems;
  console.log(`   ${items.length} unique products ready (${baselineItems} baseline, ${promoItems} current-offer/no-baseline)`);

  // For mymarket-photo-barcodes.mjs, the next step of the same workflow job.
  if (process.env.LINKS_FILE) {
    const links = Object.fromEntries(items.filter((it) => it.url).map((it) => [it.chainItemcode, it.url]));
    fs.writeFileSync(process.env.LINKS_FILE, JSON.stringify(links));
    console.log(`   ${Object.keys(links).length} product pages → ${process.env.LINKS_FILE}`);
  }

  const report = await ingestCatalog({ chain: 'mymarket', items, dryRun: DRY_RUN, extraWarnings });
  console.log(`\nDone - created=${report.created} existing=${report.existing} mapped=${report.mapped} snapshots=${report.snapshots} err=${report.errors}`);
  const smokeOk = DRY_RUN && report.total > 0 && report.errors === 0;
  process.exit(report.healthOk || smokeOk ? 0 : 1);
}

run().catch((e) => {
  console.error(`\n${e.stack || e.message}`);
  process.exit(1);
});
