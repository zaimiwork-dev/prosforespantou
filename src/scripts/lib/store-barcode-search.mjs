// A store's own site search, asked by barcode (2026-12-06, owner: «we need a
// way to register all of our items in barcodes»). Both stores answer a GTIN
// with their own item — measured 2026-12-06 against item codes we already knew:
//   Μασούτης  POST /api/eshop/SearchAllItemsWithCouponsV2 (the site's search
//             page; Itemcode = the typed text) — 8 of 9 exact, 0 wrong, 1 none
//   My Market GET /search?query=<barcode> (the site's «scan the code» search)
//             — one product card, the same item code our offers scraper reads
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

/**
 * What one answer means. results: 1 = a hit (code + name), 0 = the store does
 * not have it, 2+ = ambiguous (not used), -1 = one item whose stated net size
 * disagrees with EVERY name we know for this barcode (a search that matched
 * the digits loosely — not used, kept for review).
 */
export function decideLookup(items, knownNames = []) {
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

export const STORE_SEARCHES = { masoutis: makeMasoutis, mymarket: makeMyMarket };
