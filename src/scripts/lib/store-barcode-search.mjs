// A store's own site search, asked by barcode (2026-12-06, owner: «we need a
// way to register all of our items in barcodes»). Both stores answer a GTIN
// with their own item — measured 2026-12-06 against item codes we already knew:
//   Μασούτης  POST /api/eshop/SearchAllItemsWithCouponsV2 (the site's search
//             page; Itemcode = the typed text) — 8 of 9 exact, 0 wrong, 1 none
//   My Market GET /search?query=<barcode> (the site's «scan the code» search)
//             — one product card, the same item code our offers scraper reads
//   AB        GET /api/v1/?operationName=GetProductSearch (the site's search
//             page; persisted-query hash read once per run from the page in a
//             browser — ab.gr serves GitHub runners only) — 4 of 6 exact, 1 none,
//             1 a nameless placeholder item «.» (ignored, see realItem)
// Their item records still carry no barcode field (Μασούτης `Barcode` is null),
// so asking is the only way in. src/scripts/barcode-lookup.mjs drives it.
import { load } from 'cheerio';
import { fetchWithBackoff } from './polite-http.mjs';
import { sameNetSize } from '../../lib/pack-info.ts';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

/** Μασούτης search answer → the items in it (suggestion rows carry no Itemcode). */
export function masoutisItems(json) {
  if (!Array.isArray(json)) return [];
  const seen = new Map();
  for (const x of json) {
    const code = x?.Itemcode ? String(x.Itemcode).trim() : '';
    if (code && !seen.has(code)) seen.set(code, { code, name: String(x.ItemDescr ?? '').trim() });
  }
  return [...seen.values()];
}

/** My Market search page → the product cards on it (same code rule as adapters/mymarket.mjs). */
export function myMarketItems(html) {
  const $ = load(String(html ?? ''));
  const seen = new Map();
  $('article[data-google-analytics-item-value]').each((_, el) => {
    const $a = $(el);
    let an = null;
    try { an = JSON.parse($a.attr('data-google-analytics-item-value') || ''); } catch { return; }
    if (!an?.name) return;
    const code = String(
      $a.find('[data-add-to-cart-variant-value]').first().attr('data-add-to-cart-variant-value')
      || $a.attr('data-id') || an.id || '',
    ).trim();
    if (code && !seen.has(code)) seen.set(code, { code, name: String(an.name).trim() });
  });
  return [...seen.values()];
}

// AB's search answers some barcodes with a placeholder item named «.»: an
// item without a real name is never a hit.
const realItem = (it) => (String(it?.name ?? '').match(/\p{L}/gu) || []).length >= 3;

/** AB GetProductSearch answer → its items, brand in front (AB keeps it apart). */
export function abItems(json) {
  const d = json?.data || {};
  const box = d.productSearch || d.productSearchV2 || Object.values(d).find((v) => v && Array.isArray(v.products));
  const seen = new Map();
  for (const p of box?.products || []) {
    const code = p?.code != null ? String(p.code).trim() : '';
    if (!code || seen.has(code)) continue;
    const name = String(p.name ?? '').replace(/\s+/g, ' ').trim();
    const brand = String(p.manufacturerName ?? '').replace(/\s+/g, ' ').trim();
    const full = brand && brand !== '-' && !name.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${name}` : name;
    seen.set(code, { code, name: full });
  }
  return [...seen.values()];
}

/**
 * What one answer means. results: 1 = a hit (code + name), 0 = the store does
 * not have it, 2+ = ambiguous (not used), -1 = one item whose stated net size
 * disagrees with EVERY name we know for this barcode (a search that matched
 * the digits loosely — not used, kept for review).
 */
export function decideLookup(allItems, knownNames = []) {
  const items = allItems.filter(realItem);
  if (!items.length) return { results: 0, code: null, name: null };
  if (items.length > 1) return { results: items.length, code: null, name: null };
  const [it] = items;
  const names = knownNames.filter(Boolean);
  if (names.length && !names.some((n) => sameNetSize(n, it.name))) return { results: -1, code: it.code, name: it.name };
  return { results: 1, code: it.code, name: it.name };
}

function makeMasoutis() {
  const BASE = 'https://www.masoutis.gr/api/eshop';
  const H = { 'Content-Type': 'application/json', Origin: 'https://www.masoutis.gr', Referer: 'https://www.masoutis.gr/', 'User-Agent': UA };
  let cred = null;
  let used = 0;
  async function login() {
    const r = await fetchWithBackoff(`${BASE}/GetCred`, { headers: { ...H, authorization: 'Bearer null' } }, { label: 'Μασούτης GetCred' });
    if (!r.ok) throw new Error(`GetCred HTTP ${r.status}`);
    const c = await r.json();
    cred = { uid: c.Uid, usl: c.Usl, key: c.Key };
    used = 0;
  }
  return async function search(barcode) {
    if (!cred || used >= 400) await login();
    used++;
    const body = JSON.stringify({ PassKey: 'Sc@NnSh0p', Itemcode: barcode, ItemDescr: '0', IfWeight: '1', ServiceResponse: '', Token: '', Zip: '', BrandName: '', TeamId: '', ExtraFilter: '' });
    let r = await fetchWithBackoff(`${BASE}/SearchAllItemsWithCouponsV2`, { method: 'POST', headers: { ...H, ...cred }, body }, { label: `Μασούτης search ${barcode}` });
    if (r.status === 401 || r.status === 403) {
      await login();
      r = await fetchWithBackoff(`${BASE}/SearchAllItemsWithCouponsV2`, { method: 'POST', headers: { ...H, ...cred }, body }, { label: `Μασούτης search ${barcode}` });
    }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return masoutisItems(await r.json());
  };
}

function makeMyMarket() {
  const H = { 'User-Agent': UA, 'Accept-Language': 'el-GR,el;q=0.9' };
  return async function search(barcode) {
    const r = await fetchWithBackoff(`https://www.mymarket.gr/search?query=${encodeURIComponent(barcode)}`, { headers: H }, { label: `My Market search ${barcode}` });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return myMarketItems(await r.text());
  };
}

// AB's Apollo client sends a persisted-query hash, computed at runtime in the
// browser; it changes when AB ships a new build. Read it from one real search
// page load (Playwright, loaded only for AB), reuse it for the whole run, and
// read it again if AB answers PersistedQueryNotFound.
let stealthUsed = false;
export async function captureAbSearchHash() {
  const { chromium } = await import('playwright-extra');
  if (!stealthUsed) {
    const { default: stealth } = await import('puppeteer-extra-plugin-stealth');
    chromium.use(stealth());
    stealthUsed = true;
  }
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await (await browser.newContext({ locale: 'el-GR', userAgent: UA })).newPage();
    let hash = null;
    page.on('request', (req) => {
      const u = req.url();
      if (!/ab\.gr\/api\/v1/.test(u) || !/operationName=GetProductSearch/.test(u)) return;
      try { hash = JSON.parse(new URL(u).searchParams.get('extensions')).persistedQuery.sha256Hash; } catch { /* keep looking */ }
    });
    await page.goto('https://www.ab.gr/search?q=nescafe', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
    for (let i = 0; i < 20 && !hash; i++) await new Promise((r) => setTimeout(r, 500));
    if (!hash) throw new Error('AB search hash not seen on the search page');
    return hash;
  } finally {
    await browser.close();
  }
}

function makeAb() {
  const H = {
    'User-Agent': UA, Accept: 'application/json', 'Accept-Language': 'el-GR,el;q=0.9',
    Origin: 'https://www.ab.gr', Referer: 'https://www.ab.gr/search',
    'x-apollo-operation-name': 'GetProductSearch', 'apollo-require-preflight': 'true',
  };
  let hash = process.env.AB_SEARCH_HASH || null;
  const urlFor = (barcode) => {
    // The page's own variables, with spelling suggestions OFF: a barcode must
    // never be «corrected» into a different number.
    const variables = { lang: 'gr', searchQuery: barcode, pageNumber: 0, pageSize: 20, filterFlag: true, fields: 'PRODUCT_TILE', plainChildCategories: true, useSpellingSuggestion: false };
    const ext = { persistedQuery: { version: 1, sha256Hash: hash } };
    return `https://www.ab.gr/api/v1/?operationName=GetProductSearch&variables=${encodeURIComponent(JSON.stringify(variables))}&extensions=${encodeURIComponent(JSON.stringify(ext))}`;
  };
  return async function search(barcode) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!hash) hash = await captureAbSearchHash();
      const r = await fetchWithBackoff(urlFor(barcode), { headers: H }, { label: `AB search ${barcode}` });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      if (j.errors?.some((e) => /PersistedQueryNotFound/i.test(e.message || ''))) { hash = null; continue; }
      if (j.errors) throw new Error(`GraphQL: ${JSON.stringify(j.errors).slice(0, 160)}`);
      return abItems(j);
    }
    throw new Error('AB search hash rejected twice');
  };
}

export const STORE_SEARCHES = { masoutis: makeMasoutis, mymarket: makeMyMarket, ab: makeAb };
