// AB Vasilopoulos FULL-CATALOG scraper (CI only — Akamai 403s dev machines).
//
// Discovered via probe-ab-catalog: the full catalog is the ProductList persisted
// query with productListingType:'CATEGORY' + a root categoryCode, paginated.
// The rootCategoryFacet lists the ~14 departments that cover the whole store
// (~10k products). AB exposes no GTIN → SKU-keyed Products (code) via
// ingestCatalog. `price.value` is the regular shelf price (current promos are
// captured separately by the offers adapter), so every category product yields
// a 'normal' baseline.
//
// Usage (runs in CI):
//   node src/scripts/ab-catalog.mjs
//   DRY_RUN=1 / LIMIT=N for smoke tests.
//
// dotenv first (ESM hoist trap — DB import comes later via ingest-catalog).
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

import { ingestCatalog } from './lib/ingest-catalog.mjs';
import { abPhoto } from '../lib/chain-images.ts';
import { abItemName } from './lib/ab-name.mjs';
import { envInt, fetchWithBackoff, pace } from './lib/polite-http.mjs';
import { KNOWN_PQ_HASH, resolvePqHash } from './lib/ab-persisted-query.mjs';

const DRY_RUN = process.env.DRY_RUN === '1';
const LIMIT = process.env.LIMIT ? parseInt(process.env.LIMIT, 10) : Infinity;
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

// Does ΑΒ mark its silent price cuts? On 2026-12-24 some 1,390 items cost exactly
// 15, 20, 25, 30 or 40 % less than days before, and are not among the ~960 of its
// list of promotions. ab.gr answers only GitHub, so the run prints what the store
// says about such prices. Nothing is stored; to be decided from the log.
async function printPriceMarks(products) {
  const euro = (s) => parseFloat(String(s ?? '').replace(/[^\d.,]/g, '').replace(',', '.'));
  const count = (test) => products.filter(test).length;
  const promos = {};
  for (const p of products) for (const t of new Set((p.potentialPromotions ?? []).map((x) => x.promotionType))) promos[t] = (promos[t] ?? 0) + 1;
  console.log(`   price marks on ${products.length} products: wasPrice ${count((p) => p.price?.wasPrice != null)}, showStrikethroughPrice ${count((p) => p.price?.showStrikethroughPrice)}, a lower discounted price ${count((p) => euro(p.price?.discountedPriceFormatted) < p.price?.value - 0.005)}, promotions ${JSON.stringify(promos)}`);
  const { default: prisma } = await import('../lib/prisma.ts');
  const fell = await prisma.$queryRaw`
    SELECT code, was, price FROM (
      SELECT chain_itemcode AS code, price, recorded_at, lag(price) OVER w AS was, lead(price) OVER w AS next
      FROM price_snapshots WHERE supermarket = 'ab' AND kind = 'normal' AND recorded_at > now() - interval '60 days'
      WINDOW w AS (PARTITION BY product_id, chain_itemcode ORDER BY recorded_at)) s
    WHERE next IS NULL AND price < was * 0.86 AND recorded_at > now() - interval '21 days'`;
  const byCode = new Map(products.map((p) => [String(p.code), p]));
  const seen = fell.filter((f) => byCode.has(f.code));
  console.log(`   the answer's fields: ${Object.keys(products[0] ?? {}).join(', ')}`);
  console.log(`   ${seen.length} of them fell by 15 % or more in three weeks; what ΑΒ says about eight:`);
  for (const f of seen.filter((_, i) => i % Math.ceil(seen.length / 8) === 0)) {
    const p = byCode.get(f.code);
    const { value, wasPrice, showStrikethroughPrice, discountedPriceFormatted, priceType } = p.price ?? {};
    console.log(`      ${f.code} «${p.name}» ${f.was} → ${f.price}: ${JSON.stringify({ value, wasPrice, showStrikethroughPrice, discountedPriceFormatted, priceType, promotions: (p.potentialPromotions ?? []).map((x) => x.title || x.description || x.promotionType), badges: p.badges ?? p.badgeBrand ?? null })}`);
  }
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

  let items = [...byCode.values()].map(toCatalogItem).filter(Boolean);
  if (items.length > LIMIT) items = items.slice(0, LIMIT);
  console.log(`   ${items.length} catalog products ready`);

  await printPriceMarks([...byCode.values()]).catch((e) => console.log(`   price marks: ${e.message}`));

  const report = await ingestCatalog({ chain: 'ab', items, dryRun: DRY_RUN, extraWarnings });
  console.log(`\n✅ AB catalog — created=${report.created} existing=${report.existing} mapped=${report.mapped} snapshots=${report.snapshots} err=${report.errors} (of ${report.total})`);
  // Red when a list was missing or rows failed, like the other stores' catalogues.
  process.exit(report.healthOk || DRY_RUN || Number.isFinite(LIMIT) ? 0 : 1);
}

run().catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
