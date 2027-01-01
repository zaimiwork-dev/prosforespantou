// Masoutis FULL-CATALOG scraper.
//
// Uses Masoutis' own e-shop API, not Wolt:
//   1. POST GetScanNShopMenuAllLevelsAutoScheduler to discover shelf categories.
//   2. POST GetPromoItemWithListCouponsSubCategoriesAutoPromosv2 for each
//      category/page pair. Despite the endpoint name, normal category pages use
//      the same API shape and return the full shelf listing for that category.
//   3. Feed all rows to ingestCatalog, keyed by Masoutis Itemcode.
//
// Current official web/leaflet offer Itemcodes are fetched first and marked
// baseline:false, so a "MONO" promo price is never written as a normal shelf
// baseline.
//
// Usage:
//   node src/scripts/masoutis-catalog.mjs
//   DRY_RUN=1 ...
//   MAX_CATEGORIES=2 ...          # smoke test
//   LIMIT=500 ...                 # stop after N unique products
//   PACE_MS=900 JITTER_MS=400 ...

import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

import { ingestCatalog } from './lib/ingest-catalog.mjs';
import { envInt, fetchWithBackoff, pace } from './lib/polite-http.mjs';
import { getCred, leafletIsOver, readList, soldByWeight } from './adapters/masoutis.mjs';
import { PER_KILO_NOTE } from '../lib/offer-unit.ts';

const DRY_RUN = process.env.DRY_RUN === '1';
const LIMIT = process.env.LIMIT ? parseInt(process.env.LIMIT, 10) : Infinity;
const MAX_CATEGORIES = process.env.MAX_CATEGORIES ? parseInt(process.env.MAX_CATEGORIES, 10) : Infinity;
const MAX_PAGES_PER_CATEGORY = envInt('MAX_PAGES_PER_CATEGORY', 20);
const PAGE_SIZE = 50;
const PACE_MS = envInt('PACE_MS', 900);
const JITTER_MS = envInt('JITTER_MS', 400);
const BASE = 'https://www.masoutis.gr/api/eshop';

const HEADERS = {
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'el-GR,el;q=0.9,en;q=0.8',
  'Content-Type': 'application/json',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Origin: 'https://www.masoutis.gr',
  Referer: 'https://www.masoutis.gr/',
};

function asNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

async function postJson(cred, path, body, label) {
  const res = await fetchWithBackoff(`${BASE}/${path}`, {
    method: 'POST',
    headers: { ...HEADERS, uid: cred.uid, usl: cred.usl, key: cred.key },
    body: JSON.stringify(body),
  }, { label });
  if (!res.ok) throw new Error(`${label} failed - HTTP ${res.status}`);
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${label} returned non-JSON: ${text.slice(0, 120)}`);
  }
}

async function fetchMenu(cred) {
  const rows = await postJson(
    cred,
    'GetScanNShopMenuAllLevelsAutoScheduler',
    { PassKey: 'Sc@NnSh0p' },
    'Masoutis catalog menu',
  );
  if (!Array.isArray(rows)) throw new Error('Masoutis catalog menu was not an array');
  return rows;
}

function catalogCategories(menuRows) {
  const byCode = new Map();
  for (const row of menuRows) {
    const rootCode = String(row.HeaderMenuItem || '').trim();
    const subCode = String(row.MenuItemcode || '').trim();
    if (row.ItemLevel !== 2 || !rootCode || !subCode) continue;

    // Real shelf departments use the e-shop category root as HeaderMenuItem
    // (544, 568, 727, ...). Special collections/offers are small synthetic
    // roots (0, 2, 5, 6, 7, 10, 11, 13) and duplicate the same products.
    if (Number(rootCode) < 500) continue;

    const code = `${rootCode},${subCode}`;
    if (byCode.has(code)) continue;
    byCode.set(code, {
      code,
      root: String(row.HeaderMenuItemDescr || '').trim(),
      name: String(row.MenuItemDescr || '').trim(),
      href: row.MenuItemLinkDescr || null,
    });
  }
  return [...byCode.values()];
}

export async function fetchRows(cred, code, page, label) {
  const rows = await postJson(
    cred,
    'GetPromoItemWithListCouponsSubCategoriesAutoPromosv2',
    {
      PassKey: 'Sc@NnSh0p',
      Itemcode: code,
      ItemDescr: '0',
      IfWeight: String(page),
      ServiceResponse: '',
      Token: '',
      Zip: '',
      BrandName: '',
      TeamId: '',
      ExtraFilter: '',
    },
    label,
  );
  // Nothing (null) is what follows a last page of exactly 50; anything else that is
  // no list is a failure, not an empty shelf.
  const list = rows == null ? [] : Array.isArray(rows) ? rows : rows.items ?? rows.Items;
  if (!Array.isArray(list)) throw new Error(`${label}: no list but ${JSON.stringify(rows).slice(0, 200)}`);
  return list;
}

/** Today's offers of the week and of the leaflet: { codes, unread: what of them was not read }. */
export async function offersToday(cred) {
  const codes = new Set();
  const unread = [];
  for (const list of ['0,1', '0,2']) {
    const { rows, total, whole } = await readList(cred, list, { limit: Infinity, log: () => {} });
    for (const code of rows.keys()) codes.add(code);
    // Between two leaflets there is none, and every price on the shelf is the regular one.
    if (list === '0,2' && !rows.size && await leafletIsOver(cred, { log: () => {} })) continue;
    if (!whole || !rows.size) unread.push(`offer list ${list}: ${rows.size} of ${total ?? 'an unknown number'} read; no regular price was taken tonight`);
  }
  return { codes, unread };
}

function isCurrentOffer(raw, offerCodes) {
  const code = raw.Itemcode != null ? String(raw.Itemcode) : null;
  if (code && offerCodes.has(code)) return true;
  const price = asNumber(raw.PosPrice);
  const start = asNumber(raw.StartPrice);
  if (price && start && start > price) return true;
  if (raw.CouponID || raw.CouponDiscount || raw.AmountWithCoupon) return true;
  return false;
}

function toCatalogItem(raw, category, offerCodes) {
  const price = asNumber(raw.PosPrice ?? raw.Price);
  const chainItemcode = raw.Itemcode != null ? String(raw.Itemcode) : null;
  const name = String(raw.ItemDescr || '').trim();
  if (!price || !chainItemcode || !name) return null;

  return {
    chainItemcode,
    name,
    price,
    barcode: null,
    brand: String(raw.BrandNameDesciption || '').trim() || null,
    // «8.07€/κιλ» is a price, not a size, and it stays after the price moves.
    unitStated: soldByWeight(raw),
    unitInfo: soldByWeight(raw) ? PER_KILO_NOTE : String(raw.ItemSize || raw.ItemVolume || (raw.IfWeight ? 'kg' : '')).trim() || null,
    imageUrl: raw.PhotoData || raw.PhotoLink || null,
    category: `${category.root}/${category.name}`,
    baseline: !isCurrentOffer(raw, offerCodes),
  };
}

async function run() {
  console.log(`Masoutis CATALOG scraper${DRY_RUN ? ' (DRY_RUN)' : ''}`);
  console.log(`   pace: ${PACE_MS}ms + jitter ${JITTER_MS}ms; max pages/category: ${MAX_PAGES_PER_CATEGORY}`);
  const extraWarnings = [];
  if (Number.isFinite(LIMIT)) extraWarnings.push(`LIMIT=${LIMIT} active; catalog run is intentionally partial.`);
  if (Number.isFinite(MAX_CATEGORIES)) extraWarnings.push(`MAX_CATEGORIES=${MAX_CATEGORIES} active; catalog run is intentionally partial.`);

  const cred = await getCred();
  const menu = await fetchMenu(cred);
  let categories = catalogCategories(menu);
  console.log(`   ${categories.length} shelf categories discovered`);
  if (Number.isFinite(MAX_CATEGORIES)) categories = categories.slice(0, MAX_CATEGORIES);

  // An offer we did not read looks like a regular price («μόνo 1,99» has no other sign),
  // so with a list missing no price of tonight is taken for one.
  const { codes: offerCodes, unread } = await offersToday(cred);
  extraWarnings.push(...unread);
  console.log(`   ${offerCodes.size} current official offer Itemcodes will skip normal baselines`);

  const byCode = new Map();
  let catIdx = 0;
  for (const category of categories) {
    catIdx++;
    let fetchedForCategory = 0;
    try {
      for (let page = 1; page <= MAX_PAGES_PER_CATEGORY; page++) {
        const rows = await fetchRows(cred, category.code, page, `Masoutis ${category.code} page ${page}`);
        fetchedForCategory += rows.length;
        for (const row of rows) {
          const item = toCatalogItem(row, category, offerCodes);
          if (item && unread.length) item.baseline = false;
          if (item && !byCode.has(item.chainItemcode)) byCode.set(item.chainItemcode, item);
        }
        process.stdout.write(`\r   category ${catIdx}/${categories.length} ${category.code} page ${page} - unique: ${byCode.size}      `);
        if (byCode.size >= LIMIT) break;
        if (rows.length < PAGE_SIZE) break;
        if (page === MAX_PAGES_PER_CATEGORY) {
          extraWarnings.push(`Category ${category.code} hit MAX_PAGES_PER_CATEGORY=${MAX_PAGES_PER_CATEGORY}; partial category.`);
        }
        await pace(PACE_MS, JITTER_MS);
      }
    } catch (e) {
      const warning = `Category ${category.code} failed (${e.message}); partial catalog.`;
      console.log(`\n   ${warning}`);
      extraWarnings.push(warning);
    }
    if (fetchedForCategory === 0) console.log(`\n   Category ${category.code} returned 0 rows; continuing.`);
    if (byCode.size >= LIMIT) break;
    await pace(PACE_MS, JITTER_MS);
  }
  console.log('');

  let items = [...byCode.values()];
  if (items.length > LIMIT) items = items.slice(0, LIMIT);
  const baselineItems = items.filter((it) => it.baseline !== false).length;
  const promoItems = items.length - baselineItems;
  console.log(`   ${items.length} unique products ready (${baselineItems} baseline, ${promoItems} current-offer/no-baseline)`);

  const report = await ingestCatalog({ chain: 'masoutis', items, dryRun: DRY_RUN, extraWarnings });
  console.log(`\nDone - created=${report.created} existing=${report.existing} mapped=${report.mapped} snapshots=${report.snapshots} err=${report.errors}`);
  const smokeOk = DRY_RUN && report.total > 0 && report.errors === 0;
  process.exit(report.healthOk || smokeOk ? 0 : 1);
}

// Only when started by name, so that the tests can load it.
if (process.argv[1] && /[\\/]masoutis-catalog\.mjs$/.test(process.argv[1])) run().catch((e) => { console.error(`\n${e.stack || e.message}`); process.exit(1); });
