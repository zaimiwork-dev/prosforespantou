// AB Vasilopoulos FULL-CATALOG scraper (CI only — Akamai 403s dev machines).
//
// Discovered via probe-ab-catalog: the full catalog is the ProductList persisted
// query with productListingType:'CATEGORY' + a root categoryCode, paginated.
// The rootCategoryFacet lists the ~14 departments that cover the whole store
// (~10k products). AB exposes no GTIN → SKU-keyed Products (code) via
// ingestCatalog. `price.value` is the regular shelf price (current promos are
// captured separately by the offers adapter), so every category product yields
// a 'normal' baseline, except what ΑΒ has on offer here without listing it (shelfItems).
//
// Usage (runs in CI):
//   node src/scripts/ab-catalog.mjs
//   DRY_RUN=1 / LIMIT=N for smoke tests.
//   AB_SHELF=1 writes the offers of shelfItems; without it the run only says what they are.
//
// dotenv first (ESM hoist trap — DB import comes later via ingest-catalog).
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

import { ingestCatalog } from './lib/ingest-catalog.mjs';
import { abPhoto } from '../lib/chain-images.ts';
import { parseAbDate } from './adapters/ab.mjs';
import { abItemName } from './lib/ab-name.mjs';
import { shelfLabel, shelfOffers } from './lib/ab-shelf.mjs';
import { ingestOffers, printReport, withDbRetry } from './lib/ingest-offers.mjs';
import { fetchRegularReadings } from './lib/snapshot-seen.mjs';
import { envInt, fetchWithBackoff, pace } from './lib/polite-http.mjs';
import { KNOWN_PQ_HASH, resolvePqHash } from './lib/ab-persisted-query.mjs';

const DRY_RUN = process.env.DRY_RUN === '1';
const LIMIT = process.env.LIMIT ? parseInt(process.env.LIMIT, 10) : Infinity;
const SHELF = process.env.AB_SHELF === '1';
const LABELS_FROM = 1000; // «Μόνο» stood on 4,163 to 4,210 products every night of 12/2026
const PACE_MS = envInt('PACE_MS', 900);
const JITTER_MS = envInt('JITTER_MS', 500);
const PAGE_SIZE = 50;
const MAX_PAGES = envInt('MAX_PAGES', 400);

const ENDPOINT = 'https://www.ab.gr/api/v1/';
// Same rotating persisted-query hash as the offers adapter — this used to be a
// second hardcoded copy, so the two could silently drift. Resolved at run time
// from ScraperState (recovered from AB's live frontend) with this as fallback.
// The weekly catalog run has been failing on the 2026-08 rotation since 08-02.
let PQ_HASH = KNOWN_PQ_HASH;
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
  Accept: 'application/json',
  'Accept-Language': 'el-GR,el;q=0.9',
  Origin: 'https://www.ab.gr',
  Referer: 'https://www.ab.gr/search',
  'x-apollo-operation-name': 'ProductList',
  'apollo-require-preflight': 'true',
};
// The departments ΑΒ has. The facet below lists only those with a promotion
// today: the baby aisle (~270 items) had none from 2026-12-14 on and was skipped
// every night, with no error, until 2026-12-23. So these are always walked, and
// the facet can only add a new one.
const KNOWN_ROOTS = ['001','002','003','004','005','006','007','008','009','010','011','012','013','014'];

function buildUrl(vars) {
  const variables = encodeURIComponent(JSON.stringify({
    productCodes: '', categoryCode: '', excludedProductCodes: '', brands: '',
    keywords: '', productTypes: '', lazyLoadCount: PAGE_SIZE, pageNumber: 0,
    sort: '', searchQuery: '', hideProductsWithoutPromo: false,
    hideUnavailableProducts: true, maxItemsToDisplay: 0, includePotentialActivatableOffers: false,
    lang: 'gr', ...vars,
  }));
  const ext = encodeURIComponent(JSON.stringify({ persistedQuery: { version: 1, sha256Hash: PQ_HASH } }));
  return `${ENDPOINT}?operationName=ProductList&variables=${variables}&extensions=${ext}`;
}

async function fetchList(vars) {
  const res = await fetchWithBackoff(buildUrl(vars), { headers: HEADERS }, {
    label: `AB catalog ${vars.categoryCode || vars.productListingType || 'roots'} p${vars.pageNumber ?? 0}`,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const j = await res.json();
  if (j.errors) throw new Error(`GraphQL: ${JSON.stringify(j.errors).slice(0, 200)}`);
  return j.data?.productList || null;
}

function toCatalogItem(p) {
  const price = p.price?.value;
  const name = abItemName(p);
  if (!p.code || !name || !(price > 0)) return null;
  return {
    chainItemcode: String(p.code),
    name,
    price,                                   // regular shelf price
    imageUrl: abPhoto(p.images),
    brand: p.manufacturerName?.trim() || null,
    barcode: null,                           // AB exposes no GTIN
    aisle: p.firstLevelCategory?.name?.trim() || null, // the department; AB tells no more
    baseline: true,
  };
}

/**
 * What ΑΒ has on offer without listing it: its label «Μόνο», checked against our own
 * readings (lib/ab-shelf). Offers of their own kind, source 'shelf': the list of promotions
 * is read by another run, which would end them. Only what neither that list nor the paper
 * leaflet has. No day is shown when ΑΒ gives none, or one far away («Μόνο» for good).
 */
async function shelfItems(products) {
  const { default: prisma } = await import('../lib/prisma.ts');
  const now = new Date();
  const readings = await fetchRegularReadings(prisma, 'ab', products.filter(shelfLabel).map((p) => String(p.code)), withDbRetry);
  const live = await withDbRetry('ΑΒ offers', () => prisma.discount.findMany({
    where: { supermarket: 'ab', source: { in: ['web', 'leaflet'] }, isActive: true, validUntil: { gt: now } },
    select: { chainItemcode: true, offerType: true },
  }));
  const known = new Set(live.filter((d) => d.offerType !== 'points').map((d) => d.chainItemcode));
  const { offers, labelled, left } = shelfOffers(products, { readings, known, now });
  const lastDay = (label) => {
    const at = parseAbDate(label.endDate, { endOfDay: true });
    return at && at > now && at.getTime() - now.getTime() < 60 * 86400000 ? at.toISOString() : undefined;
  };
  const items = offers.map(({ product: p, label, price, before }) => ({
    before,
    name: abItemName(p),
    price,
    chainItemcode: String(p.code),
    brand: p.manufacturerName?.trim() || null,
    unit: p.price?.supplementaryPriceLabel2?.trim() || null,
    category: p.firstLevelCategory?.name?.trim() || 'Άλλο',
    offerType: 'mono',
    validUntil: lastDay(label),
  })).filter((it) => it.name);
  console.log(`   «Μόνο» on ${labelled} products: ${items.length} are offers, ${items.filter((i) => i.validUntil).length} with a last day; left out ${JSON.stringify(left)}`);
  return { items, labelled };
}

async function getRoots() {
  try {
    const pl = await fetchList({ productListingType: 'PROMOTION_SEARCH' });
    const f = (pl?.facets || []).find((x) => /rootCategor/i.test(x.code || x.name || ''));
    const promoted = (f?.values || []).map((v) => v.code || v.name).filter(Boolean).map(String);
    return [...new Set([...KNOWN_ROOTS, ...promoted])];
  } catch {
    return KNOWN_ROOTS;
  }
}

async function run() {
  console.log(`🛒 AB catalog scraper${DRY_RUN ? ' (DRY_RUN)' : ''}`);

  // Resolve the persisted-query hash before the first request (see PQ_HASH).
  {
    const { default: prisma } = await import('../lib/prisma.ts');
    PQ_HASH = await resolvePqHash(prisma, (m) => console.log(`   ${m}`));
  }

  const roots = await getRoots();
  console.log(`   ${roots.length} root categories: ${roots.join(',')}`);

  const byCode = new Map();
  const extraWarnings = [];
  for (const code of roots) {
    let total = null, pages = null;
    for (let page = 0; page < MAX_PAGES; page++) {
      let pl;
      try { pl = await fetchList({ productListingType: 'CATEGORY', categoryCode: String(code), pageNumber: page }); }
      catch (e) {
        const warning = `Category ${code} page ${page} failed (${e.message}); skipped rest of category.`;
        console.log(`\n   ${warning}`);
        extraWarnings.push(warning);
        break;
      }
      if (total == null) { total = pl?.pagination?.totalResults; pages = pl?.pagination?.totalPages; }
      const prods = pl?.products || [];
      for (const p of prods) if (p.code != null) byCode.set(String(p.code), p);
      process.stdout.write(`\r   cat ${code}: p${page + 1}/${pages ?? '?'} — unique total ${byCode.size}     `);
      if (pages != null && page + 1 >= pages) break;
      // An empty page is not the end while ΑΒ says that more follow (adapters/ab.mjs).
      if (prods.length === 0 && pages == null) break;
      if (byCode.size >= LIMIT) break;
      await pace(PACE_MS, JITTER_MS);
    }
    console.log('');
    if (byCode.size >= LIMIT) break;
  }

  const shelf = await shelfItems([...byCode.values()]);
  const onOffer = new Set(SHELF ? shelf.items.map((i) => i.chainItemcode) : []);
  let items = [...byCode.values()].map(toCatalogItem).filter(Boolean).map((it) => (onOffer.has(it.chainItemcode) ? { ...it, baseline: false } : it));
  if (items.length > LIMIT) items = items.slice(0, LIMIT);
  console.log(`   ${items.length} catalog products ready`);

  const report = await ingestCatalog({ chain: 'ab', items, dryRun: DRY_RUN, extraWarnings });
  console.log(`\n✅ AB catalog — created=${report.created} existing=${report.existing} mapped=${report.mapped} snapshots=${report.snapshots} err=${report.errors} (of ${report.total})`);

  // A catalogue that was not read whole, or without its labels, ends no offer.
  const whole = report.healthOk && !extraWarnings.length && shelf.labelled >= LABELS_FROM;
  const offers = await ingestOffers({
    chain: 'ab',
    source: 'shelf',
    items: shelf.items.map(({ before: _, ...item }) => item),
    dryRun: DRY_RUN || !SHELF,
    partial: !whole || Number.isFinite(LIMIT),
    siteTotal: whole ? shelf.items.length : null,
    extraWarnings: shelf.labelled >= LABELS_FROM ? [] : [`ΑΒ's label «Μόνο» is on ${shelf.labelled} products only.`],
  });
  printReport(offers);
  if (!SHELF) {
    const some = shelf.items.filter((_, i) => i % Math.ceil(shelf.items.length / 40) === 0);
    for (const i of some) console.log(`      ${i.chainItemcode} «${i.name}» ${i.before} → ${i.price}, ${i.category}, ${i.validUntil?.slice(0, 10) ?? 'no last day'}`);
    const label = shelfLabel(byCode.get(shelf.items[0]?.chainItemcode) ?? {});
    console.log(`   the label itself: ${JSON.stringify(label)}`);
  }
  // Red when a list was missing or rows failed, like the other stores' catalogues.
  process.exit((report.healthOk && (offers.healthOk || !SHELF)) || DRY_RUN || Number.isFinite(LIMIT) ? 0 : 1);
}

run().catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
