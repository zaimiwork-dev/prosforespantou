// My Market adapter.
//
// Scrapes current offers from mymarket.gr's `/offers?page=N` listing and its
// departments, and hands them to the shared ingest pipeline. See ./CONTRACT.md.
//
// Usage:
//   node src/scripts/adapters/mymarket.mjs            # all is-on-offer items
//   DRY_RUN=1 node src/scripts/adapters/mymarket.mjs  # fetch + match, no DB writes
//   LIMIT=50 node src/scripts/adapters/mymarket.mjs   # smoke test (skips deactivation)
//
// How it works:
//   1. GET https://www.mymarket.gr/offers?page=N for N = 1..ceil(total/35).
//      Page header: <span class="current-page">X από τα Y προϊόντα</span> — Y
//      uses Greek "." as thousands separator. 35 product cards per page.
//   2. Cards are read by ../lib/mymarket-cards.mjs (shared with the full
//      catalog): price, regular price, offer note, food sold by the kilo.
//   3. A card without any offer sign (no note, no regular price above the
//      price) is skipped.
//   4. The variant id of the cart form is the chainItemcode.
//   5. The list leaves offers out, so every department page is read after it.
//   6. An offer of ours that is in neither is asked for on its item's own page before
//      it ends: a sold-out item leaves every list (../lib/off-the-list).
//
// No GTIN is exposed on the listing or product detail page — matching depends on
// the chain-agnostic LLM resolver, same as AB and Sklavenitis.
//
// FRAGILITY: HTML scrape. Any change to the offer-card structure / class names
// can break the extractor. Spot-check the report's "matched + review" counts
// after every workflow run.

import { ingestOffers, printReport } from '../lib/ingest-offers.mjs';
import { mirrorImages } from '../lib/mirror-images.mjs';
import { itemPages } from '../lib/item-pages.mjs';
import { parseMyMarketCards, parseMyMarketPage } from '../lib/mymarket-cards.mjs';
import { walkDepartments } from '../lib/mymarket-departments.mjs';
import { askTheirPages, offTheList } from '../lib/off-the-list.mjs';
import { envInt, fetchWithBackoff, pace } from '../lib/polite-http.mjs';
import { wholeNumber } from '../lib/greek-number.mjs';
import { whyPartial } from '../lib/whole-list.mjs';
import { PER_KILO_NOTE, withUnitNote } from '../../lib/offer-unit.ts';
import { NOTE_SEPARATOR, ONLINE_ONLY } from '../../lib/sticker.ts';
import { photoSource } from '../../lib/chain-images.ts';

const DRY_RUN = process.env.DRY_RUN === '1';
const LIMIT = process.env.LIMIT ? parseInt(process.env.LIMIT, 10) : Infinity;
const PACE_MS = envInt('PACE_MS', 1200); // mymarket 429s above ~5 req/s; autonomous runs stay gentler
const JITTER_MS = envInt('JITTER_MS', 600);
const PAGE_SIZE = 35;
const MAX_PAGES = envInt('MAX_PAGES', 250);
const BASE = 'https://www.mymarket.gr/offers';

// NOTE: mymarket.gr returns 429 for older Chrome UA strings (Chrome 120 was
// blocked as of 2026-06-05). Keep this UA recent — if you start seeing 429s
// on every request, that's the first thing to update.
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'el-GR,el;q=0.9,en;q=0.8',
  Referer: 'https://www.mymarket.gr/',
};

// In the shop's own order a product can stand on two pages and another on none
// (2026-12-27: 5,413 of 5,607): fillFromDepartments.
// Never «sort=»: the store's robots.txt asks for that.
async function fetchPage(pg) {
  const res = await fetchWithBackoff(`${BASE}?page=${pg}`, { headers: HEADERS }, { label: `My Market page ${pg}` });
  if (!res.ok) throw new Error(`page ${pg} HTTP ${res.status}`);
  return res.text();
}

function readTotalCount(html) {
  // "5.276 προϊόντα" with Greek thousands separator.
  const m = html.match(/([0-9][0-9.]*)\s*προϊόντα/);
  return m ? wholeNumber(m[1]) : null;
}

export function toOfferItem(card) {
  // «ΠΡΟΣΦΟΡΑ» and «-20%» say nothing the before price does not.
  const plain = card.basePrice && /^(?:-?\d+\s*%|προσφορ[άα])$/i.test(card.note ?? '');
  // What the price is for: the kilo, or the pack the store's own kilo price proves.
  const unit = card.perKilo ? PER_KILO_NOTE : card.pack;
  // «WEB ONLY» tells the shopper more than «SUPER ΤΙΜΗ»; «1+1 Δώρο» stays beside it.
  const sticker = card.webOnly
    ? [ONLINE_ONLY, !plain && !/^super\s/i.test(card.note ?? '') && card.note].filter(Boolean).join(NOTE_SEPARATOR)
    : plain && unit ? null : card.note;
  return {
    name: card.name,
    price: card.price,
    originalPrice: card.basePrice,
    chainItemcode: card.sku,
    barcode: null,
    brand: card.brand,
    unit: null,
    category: card.category,
    imageUrl: card.imageUrl,
    description: unit ? withUnitNote(sticker, unit) : sticker,
    offerType: card.webOnly ? 'online' : card.basePrice ? 'strikethrough' : 'mono',
  };
}

/** What an item's own page says of its offer, for lib/off-the-list. */
export function readItsPage(html, now = new Date()) {
  const page = parseMyMarketPage(html);
  if (!page) return null;
  const { price, originalPrice, description, offerType } = toOfferItem(page);
  // The page prints the days of some offers, the lists of none.
  const days = page.validUntil && new Date(page.validUntil) > now ? { validFrom: page.validFrom, validUntil: page.validUntil } : {};
  return { code: page.sku, soldOut: page.soldOut, item: page.onOffer ? { price, originalPrice, description, offerType, ...days } : null };
}

async function getItsPage(address) {
  const res = await fetchWithBackoff(address, { headers: HEADERS }, { label: 'My Market item page', retries: 1 });
  if (res.status === 404 || res.status === 410) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

const WHOLE = 0.98; // a few sell out while we read: 6,186 of 6,187 on 2026-12-23
const READABLE = 0.9; // of the cards on the pages; with fewer the shop has changed them

/**
 * The whole list, page by page: { cards: those on offer, codes: every card read, total, partial, warnings }.
 * The store states how many products it lists. While it says more follow, a page
 * with a card too few is not the end; and a walk that ends short of that number is
 * partial, so that it ends no offer. (Σκλαβενίτης, 2026-12-07: one short page ended
 * the reading at 114 of 2,622.) So is one that stepped over an empty page: three of
 * them are 105 offers, inside the 2 % that may sell out.
 */
export async function collectOffers({ getPage, limit = Infinity, maxPages = MAX_PAGES, wait = () => pace(PACE_MS, JITTER_MS), log = console.log }) {
  const byCode = new Map();
  const listed = new Set();
  const readable = new Set();
  const warnings = [];
  let total = null;
  let pages = 0;
  let empty = 0;
  let steppedOver = 0;

  for (let page = 1; page <= maxPages; page++) {
    let html;
    try {
      html = await getPage(page);
    } catch (err) {
      // No such page: the list ends here, or it got shorter while we read.
      if (!/HTTP 404/.test(err.message) || page === 1) warnings.push(`Page ${page} failed (${err.message}).`);
      break;
    }
    if (page === 1) {
      total = readTotalCount(html);
      log(`   the store lists ${total ?? '?'} products`);
    }
    const products = [...html.matchAll(/data-product="(\d+)"/g)].map((m) => m[1]);
    if (products.length) {
      pages = page;
      steppedOver += empty;
    }
    empty = products.length ? 0 : empty + 1;
    for (const id of products) listed.add(id);
    for (const c of parseMyMarketCards(html)) {
      readable.add(c.sku);
      if (c.onOffer && !byCode.has(c.sku)) byCode.set(c.sku, c);
    }
    if (page % 20 === 0) log(`   page ${page} — ${byCode.size} offers so far`);

    if (byCode.size >= limit || empty === 3) break;
    if (total ? page * PAGE_SIZE >= total : products.length < PAGE_SIZE && page > 1) break;
    await wait();
  }

  if (steppedOver) warnings.push(`${steppedOver} page(s) in the middle of the list came without products.`);
  if (readable.size < listed.size * READABLE) warnings.push(`Only ${readable.size} of ${listed.size} cards could be read: did the shop change them?`);
  const why = whyPartial({ read: listed.size, stated: total, limit, mayMiss: (total ?? 0) * (1 - WHOLE), problems: warnings });
  for (const w of why) log(`   ⚠️ ${w} This run is partial.`);
  const cards = [...byCode.values()];
  log(`   ${cards.length} offers across ${pages} pages, ${cards.filter((c) => c.webOnly).length} only online`);
  // Every page came and could be read: what is missing, the list itself leaves out.
  const readWell = !warnings.length && total != null && !Number.isFinite(limit);
  return { cards, codes: readable, total, partial: why.length > 0, readWell, warnings: why };
}

/**
 * The store's list of offers leaves some out, with the same card and regular price in
 * their department (2026-12-27: 5,544 in the list, 5,860 in the departments; 62 of the
 * 65 offers the last two runs had ended were still on). So the departments complete it every time,
 * and a run that did not read them whole is partial: it ends no offer.
 *
 * What the store states is what it lists, with or without an offer sign, so that is what
 * is counted. On Monday 2026-12-28 at 02:30 it listed 138 of 6,008 with the sign still
 * blank (their own pages had it): counting offers only, a whole reading came out partial
 * and 26 ended offers stayed on. Without a sign nothing says what the offer is: not shown.
 */
export async function fillFromDepartments(list, { walk = walkDepartments, log = console.log } = {}) {
  const byCode = new Map(list.cards.map((c) => [c.sku, c]));
  const shelves = new Map([...list.codes].map((code) => [code, byCode.get(code)?.url ?? null]));
  const { problems } = await walk({
    log,
    onPage: ({ html }) => {
      const cards = parseMyMarketCards(html);
      for (const c of cards) shelves.set(c.sku, c.url);
      for (const c of cards) if (c.onOffer && !byCode.has(c.sku)) byCode.set(c.sku, c);
      return cards.length;
    },
  });
  const cards = [...byCode.values()];
  log(`   the departments add ${cards.length - list.cards.length} offers: ${cards.length}${problems.length ? ', but they were not read whole' : ''}`);
  const unsigned = [...list.codes].filter((code) => !byCode.has(code)).length;
  if (unsigned) log(`   ${unsigned} listed without an offer sign: not shown`);
  // Fewer than the store states, even so: not everything was seen.
  const why = whyPartial({ read: cards.length + unsigned, stated: list.total, mayMiss: list.total * (1 - WHOLE), problems });
  return { ...list, cards, shelves, partial: why.length > 0, warnings: why };
}

/** Our offers that stand on no shelf now, as their own pages have them. */
async function soldOutOffers({ shelves, dryRun }) {
  const { addressOf, warnings } = await itemPages('mymarket', shelves, { dryRun });
  const { default: prisma } = await import('../../lib/prisma.ts');
  const rows = await offTheList(prisma, { chain: 'mymarket', source: 'web', listed: new Set(shelves.keys()) });
  const asked = await askTheirPages(rows, { addressOf, getPage: getItsPage, read: (html) => readItsPage(html), wait: () => pace(PACE_MS, JITTER_MS) });
  return { items: asked.items, warnings: [...warnings, ...asked.warnings] };
}

export async function runMyMarketAdapter({ dryRun = DRY_RUN, limit = LIMIT } = {}) {
  console.log(`🛒 My Market adapter${dryRun ? ' (DRY_RUN)' : ''}`);
  const list = await collectOffers({ getPage: fetchPage, limit });
  const { cards, shelves, partial, warnings } = list.readWell ? await fillFromDepartments(list) : list;

  let offers = cards.map(toOfferItem).filter((it) => it && it.name && it.price > 0);
  if (offers.length > limit) offers = offers.slice(0, limit);
  const soldOut = shelves && !partial ? await soldOutOffers({ shelves, dryRun }) : { items: [], warnings: [] };
  offers.push(...soldOut.items);

  // cdn.mymarket.gr serves browsers but refuses the Vercel optimizer's
  // datacenter IPs (verified 2026-06-12: URLs 200 from a residential
  // connection while prod cards showed placeholders) — mirror to Supabase
  // like AB. Mirror the `original` style so the stored copy is sharp on the
  // offer page too; next/image downsizes it for cards.
  let mirrorWarnings = [];
  if (!dryRun) {
    const mirror = await mirrorImages({
      chain: 'mymarket',
      items: offers,
      match: (u) => u.includes('cdn.mymarket.gr'),
      rewrite: photoSource,
    });
    mirrorWarnings = mirror.warnings;
  }

  const report = await ingestOffers({ chain: 'mymarket', source: 'web', items: offers, dryRun, extraWarnings: [...warnings, ...soldOut.warnings, ...mirrorWarnings], partial });
  printReport(report);
  return report;
}

const isMain = import.meta.url === `file://${process.argv[1]}` ||
  import.meta.url.endsWith(process.argv[1]?.replace(/\\/g, '/'));
if (isMain) {
  runMyMarketAdapter()
    .then((report) => process.exit(report.healthOk ? 0 : 1))
    .catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
}
