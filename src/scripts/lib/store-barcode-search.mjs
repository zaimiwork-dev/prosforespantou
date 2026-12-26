// A store's own site search, asked by barcode (2026-12-06, owner: «we need a
// way to register all of our items in barcodes»). Μασούτης answers a GTIN with
// its own item: POST /api/eshop/SearchAllItemsWithCouponsV2 (the site's search
// page; Itemcode = the typed text) — 8 of 9 item codes we already knew exact,
// 0 wrong, 1 none (2026-12-06). Its item records carry no barcode (`Barcode` is
// null), so asking is the only way in. src/scripts/barcode-lookup.mjs drives it.
//
// My Market and ΑΒ answered the same way until 2026-12-23, when we stopped: their
// robots.txt asks automated visitors to leave the search alone (git has the code).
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

// ΑΒ's search answered some barcodes with a placeholder item named «.»: an
// item without a real name is never a hit.
const realItem = (it) => (String(it?.name ?? '').match(/\p{L}/gu) || []).length >= 3;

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

export const STORE_SEARCHES = { masoutis: makeMasoutis };
