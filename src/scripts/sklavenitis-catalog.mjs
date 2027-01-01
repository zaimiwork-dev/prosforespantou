// Sklavenitis FULL-CATALOG scraper.
//
// The offers adapter (adapters/sklavenitis.mjs) only reads /sylloges/prosfores/
// — the current-offer collection. This companion walks sklavenitis.gr's real
// category tree to collect EVERY official shelf product, including ordinary
// non-offer items, so the chain stops being "offers-only" (the owner's
// non-negotiable: own every official chain product, not just the deals).
//
// How it works:
//   1. GET /katigories/ — the server-rendered category index — and keep every
//      leaf browse category (depth-2 slug pairs, e.g. /allantika/loykanika/).
//   2. Paginate each category via ?pg=N to completion (the header reports
//      "X από τα Y προϊόντα"; stop at Y or a short page).
//   3. Feed every product card to ingestCatalog keyed by Sklavenitis' own SKU
//      (data-productsku). Non-offer cards write a kind='normal' shelf-price
//      baseline; cards flagged on-offer (`main-price--previous`) create/keep the
//      Product + SKU mapping but skip the baseline so a promo price is never
//      recorded as a normal price. Sklavenitis exposes no GTIN, so identity is
//      the chain SKU via ChainProductMapping (same shape as the offers pipeline).
//
// Usage:
//   node src/scripts/sklavenitis-catalog.mjs
//   DRY_RUN=1 ...                  # no DB writes
//   LIMIT=200 ...                  # smoke test (cap total unique products)
//   MAX_CATEGORIES=2 ...           # category smoke test
//   MAX_PAGES_PER_CATEGORY=5 ...   # cap per category
//   PACE_MS=1500 JITTER_MS=800 ... # safe autonomous pacing (default)
//   PROXY_URL=... ...              # route via proxy when IP-blocked (CI)
//   REQUIRE_PROXY=1 ...            # skip entirely if no PROXY_URL (autonomous CI)
//
// FRAGILITY: HTML scraping. The selectors mirror adapters/sklavenitis.mjs; a
// markup change at sklavenitis.gr can break both. Spot-check after running.

import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

import { load as loadHtml } from 'cheerio';
import { ingestCatalog } from './lib/ingest-catalog.mjs';
import { wholeNumber } from './lib/greek-number.mjs';
import { parseSklavenitisCards, saleNote } from './lib/sklavenitis-cards.mjs';
import { sharpChainImage } from '../lib/chain-images.ts';
import { installProxyFromEnv } from './lib/proxy-fetch.mjs';
import { envInt, fetchWithBackoff, openPage, pace } from './lib/polite-http.mjs';

const DRY_RUN = process.env.DRY_RUN === '1';
const REQUIRE_PROXY = process.env.REQUIRE_PROXY === '1';
const LIMIT = process.env.LIMIT ? parseInt(process.env.LIMIT, 10) : Infinity;
const MAX_CATEGORIES = process.env.MAX_CATEGORIES ? parseInt(process.env.MAX_CATEGORIES, 10) : Infinity;
const MAX_PAGES_PER_CATEGORY = envInt('MAX_PAGES_PER_CATEGORY', 200);
const PAGE_SIZE = 30; // fewer cards = the last page, only where the store gives no total
const PACE_MS = envInt('PACE_MS', 1500);
const JITTER_MS = envInt('JITTER_MS', 800);
const SITE = 'https://www.sklavenitis.gr';
const KATIGORIES = `${SITE}/katigories/`;

// Path prefixes under /katigories/ that are not product departments.
const NON_PRODUCT_PREFIXES = new Set([
  'about', 'account', 'voitheia-agoron', 'sitemap', 'sylloges', 'listes',
  'cctv', 'diagonismoi', 'anakoinoseis', 'oroi-hrisis', 'politiki-aporritou',
  'politiki-cookies', 'katigories',
  // Since the 2026-12 redesign the index also links these two-level pages.
  'en', 'stores', 'emarket', 'basket', 'userlists',
]);

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'el-GR,el;q=0.9,en;q=0.8',
  Referer: `${SITE}/`,
};

async function fetchHtml(url, label) {
  const res = await fetchWithBackoff(url, { headers: HEADERS }, { label, retries: 1 });
  if (!res.ok) throw new Error(`${label} HTTP ${res.status}`);
  return openPage(await res.text());
}

// Leaf browse categories from /katigories/: depth-2 slug pairs whose first
// segment is a real product department. Same raw slug pair we feed the offers
// pipeline as the native category label (see native-category-maps.ts).
async function fetchCategoryRoots() {
  const html = await fetchHtml(KATIGORIES, 'Sklavenitis category index');
  const $ = loadHtml(html);
  const byPath = new Map();

  $('a[href]').each((_, el) => {
    const href = $(el).attr('href') || '';
    // Since the 2026-12 redesign department links start with /katigories/
    // («/katigories/allantika/salamia/»); the slug pair stays dept/sub.
    const m = href.replace(SITE, '').match(/^(\/katigories)?\/([a-z0-9-]+)\/([a-z0-9-]+)\/$/);
    if (!m) return;
    if (NON_PRODUCT_PREFIXES.has(m[2])) return;
    const path = `${m[1] ?? ''}/${m[2]}/${m[3]}/`;
    if (byPath.has(path)) return;
    byPath.set(path, {
      slug: `${m[2]}/${m[3]}`,
      url: `${SITE}${path}`,
    });
  });

  const categories = [...byPath.values()];
  if (categories.length === 0) throw new Error('No Sklavenitis category roots found in /katigories/');
  return Number.isFinite(MAX_CATEGORIES) ? categories.slice(0, MAX_CATEGORIES) : categories;
}

function readTotalCount(html) {
  // Since 2026-12: «<span class="seen">30</span> από <span class="remain">2622</span> προϊόντα».
  const now = html.match(/class="remain">\s*([0-9][0-9.]*)\s*</);
  if (now) return wholeNumber(now[1]);
  // Before: "24 από τα 2.895 προϊόντα"
  const m = html.match(/από\s*τα\s*([0-9][0-9.]*)\s*προϊ/);
  return m ? wholeNumber(m[1]) : null;
}

// Cards are read by lib/sklavenitis-cards (shared with the offers adapter;
// rewritten for the 2026-12 redesign, old layout kept as a fallback).
// Normal price: a card not on offer gives it directly; an offer card that
// prints «Βασική Τιμή» gives it there (the store's own regular price). An
// offer card without one keeps its Product + mapping but writes no baseline,
// so a promo price is never recorded as the normal price.
export function extractItems(html, slug) {
  return parseSklavenitisCards(html, { site: SITE }).map((c) => {
    const normal = !c.onOffer ? c.price : c.basePrice;
    // «Πατάτες Εγχώριες 0,90 €» said nothing of the kilo unless it was on offer (2027-01-01).
    const unitInfo = saleNote(c);
    return {
      chainItemcode: c.sku,
      name: c.name,
      price: normal ?? c.price,
      // 480 px, not the list thumbnail (lib/chain-images, owner 12-03).
      imageUrl: sharpChainImage(c.imageUrl),
      category: slug,
      baseline: normal != null,
      ...(unitInfo && { unitInfo, unitStated: true }),
    };
  });
}

// Keep the safer record when an SKU appears both as normal and on-offer: prefer
// the on-offer version so we never write a promo price as a normal baseline.
function upsertCatalogItem(byCode, item) {
  const existing = byCode.get(item.chainItemcode);
  if (!existing) {
    byCode.set(item.chainItemcode, item);
    return true;
  }
  if (existing.baseline !== false && item.baseline === false) {
    byCode.set(item.chainItemcode, item);
  }
  return false;
}

/**
 * One aisle, page after page, until we hold as many products as the store says it
 * has. Never judged by a page size: its pages carry 60 cards, not the 30 we assumed,
 * and on 2026-12-30 forty aisles read to the last product were called partial.
 * A tenth may be missing (sold out while we read, a card we cannot read).
 * @param {{ slug: string, getPage: (page: number) => Promise<string>, onPage?: (cards: any[], page: number) => boolean | void, maxPages?: number, wait?: () => Promise<unknown> }} aisle
 *   onPage returns false to stop early (LIMIT): then nothing is said about the rest.
 */
export async function readAisle({ slug, getPage, onPage = () => true, maxPages = MAX_PAGES_PER_CATEGORY, wait = () => pace(PACE_MS, JITTER_MS) }) {
  const seen = new Set();
  let total = null;
  for (let page = 1; page <= maxPages; page++) {
    const html = await getPage(page);
    if (page === 1) total = readTotalCount(html);
    const cards = extractItems(html, slug);
    const before = seen.size;
    for (const card of cards) seen.add(card.chainItemcode);
    if (onPage(cards, page) === false) return { read: seen.size, total, warnings: [] };
    // An empty page, or one that brings nothing new, is the end of the aisle.
    if (seen.size === before) break;
    if (total != null && seen.size >= total) break;
    // Short page = last page, but only when the site gave no total: a card
    // we fail to read makes a full page look short (2026-12-07).
    if (total == null && cards.length < PAGE_SIZE) break;
    await wait();
  }
  const warnings = total != null && seen.size < total * 0.9
    ? [`${slug}: read ${seen.size} of the ${total} products the store lists; partial catalog.`]
    : [];
  return { read: seen.size, total, warnings };
}

async function run() {
  console.log(`Sklavenitis CATALOG scraper${DRY_RUN ? ' (DRY_RUN)' : ''}`);
  console.log(`   pace: ${PACE_MS}ms + jitter ${JITTER_MS}ms; max pages/category: ${MAX_PAGES_PER_CATEGORY}`);

  // sklavenitis.gr (Akamai) 403s datacenter IPs. PROXY_URL routes fetches via a
  // residential proxy in CI; no-op locally / without the secret.
  const proxy = installProxyFromEnv();
  if (REQUIRE_PROXY && !proxy.enabled) {
    // QUIET SKIP (2026-07-06): official path is the weekly Windows task on the
    // dev PC (see adapters/sklavenitis.mjs for the full rationale). Recording a
    // failed run here polluted admin Υγεία between healthy local runs.
    console.log('   REQUIRE_PROXY=1 but PROXY_URL is missing — quiet skip (official path: local Windows task).');
    process.exit(0);
  }

  const extraWarnings = [];
  if (Number.isFinite(LIMIT)) extraWarnings.push(`LIMIT=${LIMIT} active; catalog run is intentionally partial.`);
  if (Number.isFinite(MAX_CATEGORIES)) extraWarnings.push(`MAX_CATEGORIES=${MAX_CATEGORIES} active; catalog run is intentionally partial.`);

  const categories = await fetchCategoryRoots();
  console.log(`   ${categories.length} leaf categories discovered`);

  const byCode = new Map();
  let categoryIndex = 0;

  for (const category of categories) {
    categoryIndex++;
    let fetchedForCategory = 0;

    try {
      const aisle = await readAisle({
        slug: category.slug,
        getPage: (page) => fetchHtml(`${category.url}?pg=${page}`, `Sklavenitis ${category.slug} page ${page}`),
        onPage: (cards, page) => {
          fetchedForCategory += cards.length;
          let added = 0;
          for (const card of cards) if (upsertCatalogItem(byCode, card)) added++;
          process.stdout.write(
            `\r   category ${categoryIndex}/${categories.length} (${category.slug}) page ${page} +${added}, unique ${byCode.size}      `,
          );
          return byCode.size < LIMIT;
        },
      });
      extraWarnings.push(...aisle.warnings);
    } catch (e) {
      const warning = `${category.slug} failed (${e.message}); partial catalog.`;
      console.log(`\n   ${warning}`);
      extraWarnings.push(warning);
    }

    if (fetchedForCategory === 0) console.log(`\n   ${category.slug} returned 0 products; continuing.`);
    if (byCode.size >= LIMIT) break;
    await pace(PACE_MS, JITTER_MS);
  }
  console.log('');

  let items = [...byCode.values()];
  if (items.length > LIMIT) items = items.slice(0, LIMIT);
  const baselineItems = items.filter((it) => it.baseline !== false).length;
  const promoItems = items.length - baselineItems;
  console.log(`   ${items.length} unique products ready (${baselineItems} baseline, ${promoItems} current-offer/no-baseline)`);

  const report = await ingestCatalog({ chain: 'sklavenitis', items, dryRun: DRY_RUN, extraWarnings });
  console.log(`\nDone - created=${report.created} existing=${report.existing} mapped=${report.mapped} snapshots=${report.snapshots} err=${report.errors}`);
  const smokeOk = DRY_RUN && report.total > 0 && report.errors === 0;
  process.exit(report.healthOk || smokeOk ? 0 : 1);
}

const isMain = import.meta.url === `file://${process.argv[1]}` ||
  import.meta.url.endsWith(process.argv[1]?.replace(/\\/g, '/'));
if (isMain) {
  run().catch((e) => {
    console.error(`\n${e.stack || e.message}`);
    process.exit(1);
  });
}
