// AB Vasilopoulos adapter.
//
// Fetches current offers from ab.gr's GraphQL API (pure HTTP, no browser) and
// hands them to the shared ingest pipeline. See ./CONTRACT.md.
//
// Usage:
//   node src/scripts/adapters/ab.mjs            # all real price offers
//   DRY_RUN=1 node src/scripts/adapters/ab.mjs  # fetch + match, no DB writes
//   EXCLUDE_POINTS=1 ...                        # drop the loyalty-points offers (shown since 2026-11-23)
//
// How it works:
//   1. Replays the ProductList GraphQL operation via Apollo persisted-query hash.
//      No full query string sent — just the SHA-256 the AB frontend uses.
//   2. Paginates pageNumber 0..N until totalPages is reached. Empty pages in
//      between are normal since 2026-09-17 — see collectPromotions().
//   3. Filters to PRICE-AFFECTING promos by default. AB's PROMOTION_SEARCH
//      returns ~70% loyalty-points-only items; we skip those because they
//      aren't really discounts — since 2026-11-23 they are kept and labelled
//      as points (offerType 'points'); EXCLUDE_POINTS=1 drops them again.
//
// PERSISTED-QUERY HASH: tied to AB's frontend build, so an AB redeploy can
// rotate it and every request then answers "PersistedQueryNotFound". That is
// not hypothetical — it rotated ~2026-08-02 and this job failed nightly for
// five weeks, taking AB from ~255 live offers to 1, because recovery meant a
// human editing a constant.
// Now: the hash is read from ScraperState (recovered from AB's own frontend by
// src/scripts/recover-ab-pq-hash.mjs) and falls back to the compiled-in value.
// On PersistedQueryNotFound this exits with code 78 so CI can run the recovery
// and retry automatically.

import { ingestOffers, printReport } from '../lib/ingest-offers.mjs';
import {
  KNOWN_PQ_HASH,
  buildProductListUrl,
  resolvePqHash,
  AB_PQ_STATE_KEY,
} from '../lib/ab-persisted-query.mjs';
import { mirrorImages } from '../lib/mirror-images.mjs';
// AB writes the brand in its own field and leaves it out of the name
// («Υγρό Απορρυπαντικό Ρούχων 40 μεζούρες» is PRODERM): the card shows
// «PRODERM Υγρό …», as AB's own site shows the brand above the name (11-25).
import { abItemName, abSticker, priceDeal } from '../lib/ab-name.mjs';
import { athensTime } from '../lib/athens-dates.mjs';
import { NOTE_SEPARATOR, ONLINE_ONLY, isSoldOutOnline, withSoldOut } from '../../lib/sticker.ts';
import { abPhoto } from '../../lib/chain-images.ts';
import { envInt, fetchWithBackoff, pace } from '../lib/polite-http.mjs';
import { euros } from '../lib/greek-number.mjs';
import { whyPartial } from '../lib/whole-list.mjs';

const DRY_RUN = process.env.DRY_RUN === '1';
const LIMIT = process.env.LIMIT ? parseInt(process.env.LIMIT, 10) : Infinity;
// Points offers are ON since 2026-11-23 (owner); EXCLUDE_POINTS=1 drops them.
const INCLUDE_POINTS = process.env.EXCLUDE_POINTS !== '1';
const PACE_MS = envInt('PACE_MS', 900);
const JITTER_MS = envInt('JITTER_MS', 500);

const ENDPOINT = 'https://www.ab.gr/api/v1/';
// The hash is resolved at run time: a value recovered from AB's live
// frontend (ScraperState) wins over this compiled-in fallback, so a rotation
// heals without a deploy. See lib/ab-persisted-query.mjs.
let PQ_HASH = KNOWN_PQ_HASH; // ProductList
// 50 is the most AB serves per page (asking for 100 returns nothing at all).
// Since 2026-09-17 the size matters: AB drops items from each promotions page
// AFTER paging, so at 10 per page most pages came back empty. Measured
// 2026-09-23 in CI: size 50 → 24 pages, none empty, 599 unique offers.
const PAGE_SIZE = 50;
const MAX_PAGES = envInt('MAX_PAGES', 200);

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
  Accept: 'application/json',
  'Accept-Language': 'el-GR,el;q=0.9',
  Origin: 'https://www.ab.gr',
  Referer: 'https://www.ab.gr/search/promotions',
  'x-apollo-operation-name': 'ProductList',
  'apollo-require-preflight': 'true',
};

// Promotion types that REALLY change the shelf price. Anything else is loyalty-only.
// Owner 2026-11-23: AB's loyalty-points promotions are SHOWN, clearly labelled
// — they are not price cuts. Measured that day (probe PROBE=points): 285 «X
// Plus points for Y articles» («400 AB Plus πόντοι»), 336 «Fixed Points For
// Threshold Promotion» («Με 8€-100 ΑΒ Plus πόντοι»), all members-only.
const POINTS_PROMOS = new Set(['X Plus points for Y articles', 'Fixed Points For Threshold Promotion']);
// «-0.76€ στα 4» — money off when buying several, for everyone: a price deal
// that was being dropped with the points (14 on 11-23).
const MULTIBUY_MONEY_PROMOS = new Set(['Discount X Euros For Y Articles']);
// AB writes «0.76€»; Greek is «0,76€».
const greekNumbers = (s) => String(s ?? '').replace(/(\d)\.(\d)/g, '$1,$2').trim();

const PRICE_AFFECTING_PROMOS = new Set([
  'Buy X Get Percentage Off All Products',
  'Grocery Buy X get Y free',
  'Grocery Multi-buy',
  'Price Promotion',
  'percentageDiscount',
]);

// Shared with the probe and the recovery script so all three ask in the same
// shape — a mismatch there would make a good hash look broken.
function buildUrl(pageNumber, how) {
  return buildProductListUrl(PQ_HASH, pageNumber, PAGE_SIZE, how);
}

async function fetchPage(pageNumber, how) {
  const res = await fetchWithBackoff(buildUrl(pageNumber, how), { headers: HEADERS }, { label: `AB offers page ${pageNumber + 1}` });
  if (!res.ok) throw new Error(`page ${pageNumber} HTTP ${res.status}`);
  const j = await res.json();
  if (j.errors) {
    const persisted = j.errors.some((e) => /PersistedQueryNotFound/i.test(e.message || ''));
    if (persisted) {
      const err = new Error('PersistedQueryNotFound — AB rotated the frontend hash.');
      err.persistedQueryRotated = true;
      throw err;
    }
    throw new Error(`GraphQL errors: ${JSON.stringify(j.errors).slice(0, 300)}`);
  }
  return j.data?.productList;
}

// "31/05/2026 20:59:00" → Date (or null)
// AB's dates are «DD/MM/YYYY HH:MM:SS». The DAY is what the shopper sees
// («έως 02/12»); the time part read as +03:00 ended offers 1–3 hours early
// (20:59 in May, 16:59 Athens in December — before the evening shop), so an
// END date is kept until 23:59:59 Athens on that day (athensEndOfDay). A start
// keeps its time, read in Athens time.
export function parseAbDate(s, { endOfDay = false } = {}) {
  if (!s) return null;
  const m = String(s).match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}):(\d{2}))?/);
  if (!m) return null;
  const [, dd, mm, yyyy, h = '00', mi = '00', ss = '00'] = m;
  const at = endOfDay
    ? athensTime(yyyy, mm, dd, '23', '59', '59')
    : athensTime(yyyy, mm, dd, h, mi, ss);
  // A month 13 is no date: it must not stop the other offers from coming in.
  return Number.isNaN(at.getTime()) ? null : at;
}

// AB product → contract OfferItem (or null to skip).
export function toOfferItem(p) {
  const promos = p.potentialPromotions || [];
  const name = abItemName(p);
  if (!promos.length || !name) return null;
  const isPrice = (pr) => PRICE_AFFECTING_PROMOS.has(pr.promotionType) || pr.percentageDiscount != null;
  const { deal, members } = priceDeal(promos, isPrice);
  const isPriceAffecting = deal != null;
  // ΑΒ's own field (empty on every promotion read by hand; the run counts them).
  const online = deal?.onlineOnly === true;
  const shown = (pr) => pr.toDisplay !== false && (pr.title || pr.description);
  const multibuy = promos.find((pr) => MULTIBUY_MONEY_PROMOS.has(pr.promotionType) && shown(pr));
  const points = promos.find((pr) => POINTS_PROMOS.has(pr.promotionType) && shown(pr));
  if (!isPriceAffecting && !multibuy && !(points && INCLUDE_POINTS)) return null;

  const regular = p.price?.value;
  const discounted = euros(p.price?.discountedPriceFormatted) ?? regular;
  if (!discounted || discounted <= 0) return null;
  const originalPrice = regular && regular > discounted ? regular : null;

  // The earliest end among the promotions the card speaks of: points that stop on
  // the 26th do not end a price that holds until the 31st.
  const endDates = (isPriceAffecting ? promos.filter(isPrice) : [multibuy ?? points]).map((pr) => parseAbDate(pr.endDate, { endOfDay: true })).filter(Boolean);
  const validUntil = endDates.length ? new Date(Math.min(...endDates.map((d) => d.getTime()))) : null;

  // Not a price promotion: the one-item price stays the regular one and AB's
  // own short title is the sticker. «−0,76€ στα 4» is a deal for everyone
  // (mono); points are their own kind so every screen can say «πόντοι».
  if (!isPriceAffecting) {
    const promo = multibuy ?? points;
    return {
      name,
      price: discounted,
      originalPrice: null,
      chainItemcode: String(p.code),
      barcode: null,
      brand: p.manufacturerName?.trim() || null,
      unit: p.price?.supplementaryPriceLabel2?.trim() || null,
      category: p.firstLevelCategory?.name?.trim() || 'Άλλο',
      imageUrl: abPhoto(p.images),
      validUntil: validUntil ? validUntil.toISOString() : undefined,
      description: greekNumbers(promo.title || promo.description),
      offerType: multibuy ? 'mono' : 'points',
    };
  }

  return {
    name,
    price: discounted,
    originalPrice,
    chainItemcode: String(p.code),
    barcode: null,
    brand: p.manufacturerName?.trim() || null,
    unit: p.price?.supplementaryPriceLabel2?.trim() || null,
    category: p.firstLevelCategory?.name?.trim() || 'Άλλο',
    imageUrl: abPhoto(p.images),
    validUntil: validUntil ? validUntil.toISOString() : undefined,
    description: [members ? 'Με ΑΒ Plus' : online && ONLINE_ONLY, !originalPrice && abSticker(deal)].filter(Boolean).join(NOTE_SEPARATOR) || null,
    offerType: members ? 'member' : online ? 'online' : originalPrice ? 'strikethrough' : 'mono',
  };
}

/**
 * Every page of the promotions: { products, total: what ΑΒ says it lists, warnings,
 * partial }. ΑΒ hides about half of the list (below), so the products cannot be
 * counted against its total; the pages can. A page without a list, a walk cut at
 * maxPages and an answer without a page count are partial: they end no offer.
 */
export async function collectPromotions({ getPage, limit = Infinity, maxPages = MAX_PAGES, wait = () => pace(PACE_MS, JITTER_MS), log = (s) => { process.stdout.write(s); } }) {
  const byCode = new Map();
  const problems = [];
  let total = null;
  let pages = null;
  let read = 0;
  let empty = 0;
  for (let page = 0; page < maxPages; page++) {
    const pl = await getPage(page);
    total ??= pl?.pagination?.totalResults ?? null;
    // The largest it says: a list that grows while we read has one page more.
    if (pl?.pagination?.totalPages != null) pages = Math.max(pages ?? 0, pl.pagination.totalPages);
    const products = pl?.products ?? [];
    if (pl?.products) read++;
    else problems.push(`Page ${page + 1} came without a list.`);
    if (!products.length) empty++;
    for (const p of products) if (p.code != null) byCode.set(String(p.code), p);
    log(`\r   page ${page + 1}/${pages ?? '?'} — unique: ${byCode.size}/${total ?? '?'}   `);
    if (pages != null && page + 1 >= pages) break;
    // An empty page is NOT the end while AB says more pages remain. Since
    // 2026-09-17 AB removes items from each promotions page after paging —
    // about half the listing is hidden from a visitor who is not logged in —
    // so an empty page can sit mid-listing. Stopping at the first one is what
    // took this adapter from 341 offers to 0 for a week. Without pagination
    // there is no way to tell, so an empty page still ends the walk.
    if (products.length === 0 && pages == null) break;
    if (byCode.size >= limit) break;
    await wait();
  }
  log('\n');
  const why = whyPartial({ read, stated: pages, of: 'pages', limit, problems });
  for (const w of why) log(`   ⚠️ ${w} This run is partial.\n`);
  const warnings = empty ? [...why, `${empty} of ${pages ?? read} pages had no products.`] : why;
  return { products: [...byCode.values()], total, partial: why.length > 0, warnings };
}

/** The list, read a second time when items slipped between its pages (661 of 664 on 2026-12-31). whole: we hold every one it counts. */
export async function readWhole(o) {
  const first = await collectPromotions(o);
  if (first.partial || !first.total || first.products.length >= first.total) return { ...first, whole: !first.partial && first.total > 0 };
  const again = await collectPromotions(o);
  const products = [...new Map([...again.products, ...first.products].map((p) => [String(p.code), p])).values()];
  return { ...first, products, whole: !again.partial && products.length >= Math.max(first.total, again.total ?? 0) };
}

/**
 * The same list with what ΑΒ's e-shop has none of now: 714 promotions instead of 657 on
 * 2026-12-31. Its offers run on in the shops, and until that day each one ended in the app
 * when the item sold out online. They say so (lib/sticker withSoldOut); one that only the
 * e-shop sells is over. What counts is that the ordinary list leaves the item out: ΑΒ's own
 * `available` says true for every one of them (the first run, 52 of 52). Items also slip
 * between two pages while we read, so nothing is said unless that list was read whole.
 */
export function withUnavailable(available, everything, { whole }) {
  const there = new Set(available.map((p) => String(p.code)));
  const soldOut = (p) => {
    const it = toOfferItem(p);
    if (!it || !whole) return it;
    return it.offerType === 'online' ? null : { ...it, description: withSoldOut(it.description) };
  };
  return [...available.map(toOfferItem), ...everything.filter((p) => !there.has(String(p.code))).map(soldOut)].filter((it) => it && it.name);
}

async function run() {
  console.log(`🛒 AB adapter${DRY_RUN ? ' (DRY_RUN)' : ''}${INCLUDE_POINTS ? ' [+points]' : ''}`);

  // Prefer a hash recovered from AB's live frontend over the compiled-in one.
  // Loaded before the first request, so a rotation already healed by an earlier
  // recovery run costs this run nothing.
  {
    // '../../lib' — this file sits in src/scripts/adapters/, one level deeper
    // than the scripts that import '../lib/prisma.ts'.
    const { default: prisma } = await import('../../lib/prisma.ts');
    PQ_HASH = await resolvePqHash(prisma, (m) => console.log(`   ${m}`));
  }

  const { products, total, whole, ...first } = await readWhole({ getPage: (page) => fetchPage(page), limit: LIMIT });
  const all = await readWhole({ getPage: (page) => fetchPage(page, { unavailable: true }), limit: LIMIT });
  // Without the second list whole, a sold-out item's offer would end as if ΑΒ had ended it.
  const partial = first.partial || all.partial;
  const warnings = [...first.warnings, ...all.warnings.map((w) => `With the unavailable ones: ${w}`)];
  // What AB let us see of what it says it has. ~51% on 2026-09-23; a further
  // fall shows up here before it shows up as a thin AB on the site.
  if (total) {
    console.log(`   visible: ${products.length} of ${total} listed promotions (${Math.round((100 * products.length) / total)}%)`);
  }

  let items = withUnavailable(products, all.products, { whole });
  console.log(`   ${all.products.length} promotions with the unavailable ones; ${items.filter((it) => isSoldOutOnline(it.description)).length} of ${items.length} offers are sold out online`);
  if (items.length > LIMIT) items = items.slice(0, LIMIT);
  console.log(`   ${items.length} price-affecting offers (filtered from ${products.length} total promo rows), ${items.filter((it) => it.offerType === 'member').length} only with ΑΒ Plus, ${items.filter((it) => it.offerType === 'online').length} only online`);

  // www.ab.gr 403s every off-site image fetch (Vercel optimizer included), but
  // THIS context can reach it — mirror images to Supabase Storage and rewrite
  // imageUrl before ingest. No-op (originals kept + warning) without creds.
  let mirrorWarnings = [];
  if (!DRY_RUN) {
    const mirror = await mirrorImages({
      chain: 'ab',
      items,
      match: (u) => u.includes('www.ab.gr'),
      headers: {
        'User-Agent': HEADERS['User-Agent'],
        Accept: 'image/avif,image/webp,image/png,image/*,*/*;q=0.8',
        'Accept-Language': HEADERS['Accept-Language'],
        Referer: HEADERS.Referer,
      },
    });
    mirrorWarnings = mirror.warnings;
  }

  const report = await ingestOffers({ chain: 'ab', source: 'web', items, dryRun: DRY_RUN, extraWarnings: [...warnings, ...mirrorWarnings], partial });
  printReport(report);
  process.exit(report.healthOk ? 0 : 1);
}

// Only when started by name, so that the tests can load it.
if (process.argv[1] && /[\\/]ab\.mjs$/.test(process.argv[1])) run().catch((e) => {
  if (e.persistedQueryRotated) {
    // Distinct exit code so CI can tell "AB rotated their hash — recover and
    // retry" apart from a genuine scrape failure. Exiting 1 here every night
    // for five weeks is exactly what produced a dead chain and no signal.
    console.error(`\n❌ ${e.message}`);
    console.error(`   Recover it with: node src/scripts/recover-ab-pq-hash.mjs`);
    console.error(`   (writes ScraperState["${AB_PQ_STATE_KEY}"]; CI does this automatically)`);
    process.exit(78);
  }
  console.error(`\n❌ ${e.stack || e.message}`);
  process.exit(1);
});
