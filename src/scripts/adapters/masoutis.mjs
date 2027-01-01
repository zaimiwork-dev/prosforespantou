// Masoutis adapter.
//
// Fetches current offers straight from masoutis.gr's JSON API (no browser) and
// hands them to the shared ingest pipeline. See ./CONTRACT.md.
//
// Usage:
//   node src/scripts/adapters/masoutis.mjs              # web offers (Προσφορές Εβδομάδας, Συνδυαστικές Προσφορές)
//   SOURCE=leaflet node src/scripts/adapters/masoutis.mjs   # leaflet offers (Φυλλαδίου)
//   DRY_RUN=1 node src/scripts/adapters/masoutis.mjs    # fetch + match, no DB writes
//
// Programmatic (e.g. from a cron route):
//   import { runMasoutisAdapter } from '@/scripts/adapters/masoutis.mjs';
//   const report = await runMasoutisAdapter({ source: 'web', dryRun: false });
//
// How it works:
//   1. GET /api/eshop/GetCred → { Uid, Usl, Key } (anonymous credential).
//   2. POST /api/eshop/GetPromoItemWith... once per page. The body field
//      `IfWeight` is the page number; 50 items/page; stop when a page is short.
//      `Itemcode` is the list (LISTS below).
//
// No end date is given, on purpose (2026-12-24). The store does publish its leaflet's
// days (POST /api/masoutis/GetAllPromoWithImages: 10/12–31/12, and the leaflet's list
// changed on exactly that first day), but the list shows today's price: Pepsi 1,5 lt
// stood there at 0,98 € while the paper says 1,53 € until 31/12. Of 117 prices read
// from the paper 22 were lower in the shop, at a price nobody promises until then.

import { ingestOffers, printReport } from '../lib/ingest-offers.mjs';
import { mirrorImages } from '../lib/mirror-images.mjs';
import { envInt, fetchWithBackoff, pace } from '../lib/polite-http.mjs';
import { revalidateSite } from '../lib/revalidate-site.mjs';
import { PER_KILO_NOTE, withUnitNote } from '../../lib/offer-unit.ts';

const BASE = 'https://www.masoutis.gr/api/eshop';
// The shop's own offer lists, from its menu «Προσφορές». The combinations («1+1 Δώρο»)
// are a list apart: 29 of its 80 stood in no other on 2026-12-24.
const LISTS = {
  web: ['0,1', '0,3'], // Προσφορές Εβδομάδας, Συνδυαστικές Προσφορές
  leaflet: ['0,2'],    // Προσφορές Φυλλαδίου
};
const PAGE_SIZE = 50;
const MAX_PAGES = envInt('MAX_PAGES', 120); // safety cap (6,000 rows)
const PACE_MS = envInt('PACE_MS', 650);
const JITTER_MS = envInt('JITTER_MS', 300);

const HEADERS = {
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'el-GR,el;q=0.9,en;q=0.8',
  'Content-Type': 'application/json',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Origin: 'https://www.masoutis.gr',
  Referer: 'https://www.masoutis.gr/categories/index/prosfores',
};

export async function getCred() {
  const res = await fetchWithBackoff(`${BASE}/GetCred`, {
    headers: { ...HEADERS, authorization: 'Bearer null' },
  }, { label: 'Masoutis GetCred' });
  if (!res.ok) throw new Error(`GetCred failed — HTTP ${res.status}`);
  const c = await res.json();
  if (!c.Uid || !c.Key) throw new Error(`GetCred returned no credential: ${JSON.stringify(c).slice(0, 200)}`);
  return { uid: c.Uid, usl: c.Usl, key: c.Key };
}

/** Every leaflet and magazine the store shows on its site, with its days. */
export async function fetchLeaflets(cred) {
  const res = await fetchWithBackoff('https://www.masoutis.gr/api/masoutis/GetAllPromoWithImages', {
    method: 'POST',
    headers: { ...HEADERS, uid: cred.uid, usl: cred.usl, key: cred.key },
    body: '{}',
  }, { label: 'Masoutis leaflets' });
  if (!res.ok) throw new Error(`list of leaflets failed — HTTP ${res.status}`);
  return res.json();
}

async function fetchPage(cred, page, list) {
  const body = {
    PassKey: 'Sc@NnSh0p',
    Itemcode: list,
    ItemDescr: '0',
    IfWeight: String(page),
    ServiceResponse: '', Token: '', Zip: '', BrandName: '', TeamId: '', ExtraFilter: '',
  };
  const res = await fetchWithBackoff(`${BASE}/GetPromoItemWithListCouponsSubCategoriesAutoPromosv2`, {
    method: 'POST',
    headers: { ...HEADERS, uid: cred.uid, usl: cred.usl, key: cred.key },
    body: JSON.stringify(body),
  }, { label: `Masoutis promo page ${page}` });
  if (!res.ok) throw new Error(`promo page ${page} failed — HTTP ${res.status}`);
  const data = await res.json();
  // An empty list is an answer; anything else that is no list is a failure.
  if (data != null && !Array.isArray(data)) throw new Error(`promo page ${page}: no list but ${JSON.stringify(data).slice(0, 200)}`);
  return data ?? [];
}

// One list: { rows by item code, total the site states (null when it states none), whole }.
export async function readList(cred, list, { limit, log }) {
  const rows = new Map();
  let total = null;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const got = await fetchPage(cred, page, list);
    // The site's own pager reads the list's size from `PassKey` on the first row
    // (masoutis.gr main.js: maxItems = r[0].PassKey; pages = max/50+1). A run that
    // ends early on a short page is caught by it.
    if (page === 1) total = got.length ? (Number(got[0].PassKey) || null) : 0;
    for (const r of got) if (r.Itemcode != null) rows.set(String(r.Itemcode), r);
    log(`   list ${list}, page ${page} — ${got.length} rows — unique items: ${rows.size} / site reports ${total}`);
    if (got.length < PAGE_SIZE || (total != null && rows.size >= total)) return { rows, total, whole: rows.size >= (total ?? 0) };
    if (rows.size >= limit) break;
    await pace(PACE_MS, JITTER_MS);
  }
  return { rows, total, whole: false };
}

// Sold by weight, by the store's own two statements: `IfWeight` is true and its
// price per kilo («8.07€/κιλ») is the price itself. True for all 84 weighed
// items of the 2026-12-22 list, «Πατάτες Νευροκοπίου 3kg» 1,05 € among them.
export function soldByWeight(raw) {
  const perKilo = String(raw.ItemVolume ?? '').match(/^\s*(\d+(?:[.,]\d+)?)\s*€\s*\/\s*κιλ/i);
  return raw.IfWeight === true && Boolean(perKilo) && Math.abs(Number(perKilo[1].replace(',', '.')) - Number(raw.PosPrice)) < 0.006;
}

// What the shopper must do to get the offer, in the few words of a sticker:
//   «ΜΕ 2Τ ΕΠΙΛ P&G MIX,ΕΚΠ-10% (επιλέξτε 2)» → «-10% στα 2»
//   «1+1 ΔΩΡΟ ΟΜΟΙΑ (επιλέξτε 2)»             → «1+1 Δώρο»
// Their price is the plain price of one piece, so without this the card shows an
// offer that is not there. «μόνo» and «-35%» need no words: the prices say it.
export function buyMoreSticker(discount) {
  const t = String(discount ?? '').replace(/\s+/g, ' ').trim();
  const free = t.match(/^(\d+)\s*\+\s*(\d+)\s*ΔΩΡ/i);
  if (free) return `${free[1]}+${free[2]} Δώρο`;
  const off = t.match(/^ΜΕ\s+(\d+)\s*Τ.*ΕΚΠ\.?\s*-?\s*(\d+)\s*%/i);
  return off ? `-${off[2]}% στα ${off[1]}` : null;
}

// Masoutis raw offer → OfferItem (the contract shape).
export function toOfferItem(raw) {
  const price = Number(raw.PosPrice);
  const start = Number(raw.StartPrice);
  if (!price || price <= 0) return null; // unpriced row — skip
  const offerDescr = (raw.OfferDescr || raw.Discount || '').trim();
  const originalPrice = start > price ? start : null;
  const points = String(raw.Point ?? '').match(/\+\s*(\d+)/)?.[1]; // «+50 ΄πόντοι»
  const sticker = buyMoreSticker(raw.Discount) ?? (points ? `+${points} πόντοι` : null);
  return {
    name: (raw.ItemDescr || '').trim(),
    price,
    originalPrice,
    chainItemcode: String(raw.Itemcode),
    barcode: null, // Masoutis offers API does not expose GTIN
    brand: (raw.BrandNameDesciption || '').trim() || null,
    unit: (raw.ItemSize || raw.ItemVolume || '').toString().trim() || null,
    description: soldByWeight(raw) ? withUnitNote(sticker, PER_KILO_NOTE) : sticker,
    category: (raw.OfferCategoryDescr || '').trim() || 'Άλλο',
    imageUrl: raw.PhotoData || raw.PhotoLink || null,
    offerType: originalPrice ? 'strikethrough' : (offerDescr ? 'mono' : null),
  };
}

/**
 * The leaflet's list is empty: is the leaflet over, or did the shop not answer? On 1 January 2027
 * it was over (10/12–31/12, the next one not up yet), the empty list counted as a failed read, and
 * 3,083 prices of the day before stayed in the app. Over means: the week's list answers, the store
 * names the leaflets it has, and a minute later the leaflet's list is still empty.
 */
export async function leafletIsOver(cred, { log = console.log, waitMs = 60_000 } = {}) {
  const week = await readList(cred, LISTS.web[0], { limit: PAGE_SIZE, log });
  if (week.rows.size < PAGE_SIZE) return false;
  const shown = await fetchLeaflets(cred);
  if (!Array.isArray(shown) || shown.length === 0) return false;
  await pace(waitMs, 0);
  return (await readList(cred, LISTS.leaflet[0], { limit: PAGE_SIZE, log })).rows.size === 0;
}

// Raw SQL: «ελέγχθηκε …» stays the last day the store had them.
async function endLeaflet() {
  const { default: prisma } = await import('../../lib/prisma.ts');
  return prisma.$executeRaw`UPDATE discounts SET is_active = false WHERE supermarket = 'masoutis' AND source = 'leaflet' AND is_active`;
}

// Programmatic entry — return the ingest report instead of exiting.
export async function collectMasoutisOffers({ source = 'web', limit = Infinity, log = console.log } = {}) {
  const cred = await getCred();
  log(`   credential ok (usl=${cred.usl})`);

  const lists = [];
  for (const list of LISTS[source]) {
    if (lists.length) await pace(PACE_MS, JITTER_MS);
    lists.push(await readList(cred, list, { limit, log }));
  }
  // Without this a silent weekly list would leave the combinations looking like all
  // there is, and the week's offers would end.
  if (!lists[0].rows.size) throw new Error(`list ${LISTS[source][0]} is empty`);
  // An item of two lists once; the combination's row says how to get the offer.
  const byItemcode = new Map(lists.flatMap((l) => [...l.rows]));

  let items = [...byItemcode.values()].map(toOfferItem).filter((it) => it && it.name);
  if (items.length > limit) items = items.slice(0, limit);
  log(`   ${items.length} offers ready to ingest`);

  // Partial (nothing ends): a list with fewer items than the site states or longer
  // than MAX_PAGES, and every run with a LIMIT.
  const short = lists.flatMap((l, i) => (l.whole ? [] : [`list ${LISTS[source][i]}: ${l.rows.size} of ${l.total ?? 'an unknown number'}`]));
  if (short.length && !Number.isFinite(limit)) log(`   WARNING: ${short.join(', ')} — marking run partial`);
  const partial = Number.isFinite(limit) || short.length > 0;
  const stated = !partial && lists.every((l) => l.total != null);
  return { items, partial, reportedTotal: stated ? byItemcode.size : null };
}

// Programmatic entry — return the ingest report instead of exiting.
export async function runMasoutisAdapter({ source = 'web', dryRun = false, limit = Infinity, log = console.log } = {}) {
  log(`🛒 Masoutis adapter — source=${source}${dryRun ? ' (DRY_RUN)' : ''}`);
  let read;
  try {
    read = await collectMasoutisOffers({ source, limit, log });
  } catch (e) {
    if (source !== 'leaflet' || dryRun || Number.isFinite(limit) || !/^list .* is empty$/.test(e.message) || !(await leafletIsOver(await getCred(), { log }))) throw e;
    const ended = await endLeaflet();
    await revalidateSite('masoutis/leaflet');
    // Still a red run: the 09:00 retry looks for the next leaflet again.
    throw new Error(`the leaflet is over (${ended} offers ended) and the store has no new one yet`);
  }
  const { items, partial, reportedTotal } = read;

  // The store's photo addresses change (2026-06-12: a week of dead pictures), so the
  // copy we show is our own. A new leaflet brings hundreds at once; the job has an hour.
  let mirrorWarnings = [];
  if (!dryRun) {
    const mirror = await mirrorImages({
      chain: 'masoutis',
      items,
      match: (u) => u.includes('masoutisimagesneu.blob.core.windows.net'),
      maxNew: 1500,
      paceMs: 60,
    });
    mirrorWarnings = mirror.warnings;
  }

  return await ingestOffers({
    chain: 'masoutis',
    source,
    items,
    dryRun,
    extraWarnings: mirrorWarnings,
    partial,
    siteTotal: reportedTotal,
  });
}

// CLI behavior — only when this file is invoked directly via `node`.
const isMain = process.argv[1] && /[\\/]masoutis\.mjs$/.test(process.argv[1]);
if (isMain) {
  const source = process.env.SOURCE === 'leaflet' ? 'leaflet' : 'web';
  const dryRun = process.env.DRY_RUN === '1';
  const limit = process.env.LIMIT ? parseInt(process.env.LIMIT, 10) : Infinity;
  runMasoutisAdapter({ source, dryRun, limit })
    .then((report) => { printReport(report); process.exit(report.healthOk ? 0 : 1); })
    .catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
}
