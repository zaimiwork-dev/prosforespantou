// Sklavenitis adapter.
//
// Scrapes current offers from sklavenitis.gr's HTML offers collection page
// (Knockout.js front-end, but the offer cards are server-rendered) and hands
// them to the shared ingest pipeline. See ./CONTRACT.md.
//
// Usage:
//   node src/scripts/adapters/sklavenitis.mjs            # all offers
//   DRY_RUN=1 node src/scripts/adapters/sklavenitis.mjs  # fetch + match, no DB writes
//   LIMIT=50 node src/scripts/adapters/sklavenitis.mjs   # smoke test (skips deactivation)
//   DRY_RUN=1 LIMIT=24 MAX_PAGES=1 node ...              # one-page unblock probe
//
// How it works:
//   1. GET /sylloges/prosfores-hamiles-times/?pg=N (30 cards a page since the
//      2026-12 redesign; the total is in «<span class="remain">»). Paging stops at
//      the total, an empty page, or a page that brings nothing new; a walk that
//      ends short of the total is repeated (collectOffers).
//   2. Cards are read by lib/sklavenitis-cards (div.product, SKU at the end of the
//      product link, `.priceProduct [data-price]` = price paid). Since the redesign
//      an offer card prints «Βασική Τιμή» — the regular price — which becomes
//      originalPrice; it stays null when the card prints none.
//      No GTIN is exposed on either the grid or the product detail page, so
//      matching depends on the existing AB-style waterfall (ChainProductMapping →
//      MatchCache → PendingMatch for the LLM resolver).
//
//   3. An offer of ours the list no longer has is asked for on its item's own page
//      before it ends: a sold-out item leaves every list (../lib/off-the-list). The
//      shop's sitemap has every page, the item's code at the end of its address.
//
// FRAGILITY: the offer page is HTML scraping, so any markup change at
// sklavenitis.gr can break the selectors. Spot-check after running.

// .env.local too: it holds the R2 keys. The Windows task runs this file on the
// owner's PC, where ingest-offers' own 'dotenv/config' reads only .env (the
// database), so the image mirror said «no storage backend» on every run and
// Σκλαβενίτης pictures stayed hotlinked at 450 px (found 2026-12-03).
import 'dotenv/config';
import dotenv from 'dotenv';
import { parseSklavenitisCards, parseSklavenitisPage, saleNote } from '../lib/sklavenitis-cards.mjs';
import { ingestOffers, printReport } from '../lib/ingest-offers.mjs';
import { mirrorImages } from '../lib/mirror-images.mjs';
import { askTheirPages, offTheList } from '../lib/off-the-list.mjs';
import { photoSource, sharpChainImage } from '../../lib/chain-images.ts';
import { installProxyFromEnv } from '../lib/proxy-fetch.mjs';
import { envInt, fetchWithBackoff, openPage, pace, SiteClosed } from '../lib/polite-http.mjs';
import { wholeNumber } from '../lib/greek-number.mjs';
import { whyPartial } from '../lib/whole-list.mjs';

dotenv.config({ path: '.env.local' });

const DRY_RUN = process.env.DRY_RUN === '1';
const ALLOW_PARTIAL_DRY_RUN = process.env.ALLOW_PARTIAL_DRY_RUN === '1';
const REQUIRE_PROXY = process.env.REQUIRE_PROXY === '1';
const LIMIT = process.env.LIMIT ? parseInt(process.env.LIMIT, 10) : Infinity;
const PAGE_SIZE = 30; // 30 cards per page since the 2026-12 redesign (was 24)
const MAX_PAGES = envInt('MAX_PAGES', 200);
const MAX_WALKS = 3;
const PACE_MS = envInt('PACE_MS', 1200);
const JITTER_MS = envInt('JITTER_MS', 600);
// The old /sylloges/prosfores/ redirects here and the redirect DROPS ?pg=N
// (every page came back as page 1, 12-07) — so ask the new address directly.
const BASE = 'https://www.sklavenitis.gr/sylloges/prosfores-hamiles-times/';

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'el-GR,el;q=0.9,en;q=0.8',
  Referer: 'https://www.sklavenitis.gr/',
};

// "/trofima-pantopoleioy/ntomatika/ntomata-passata/-8494791/" →
// "trofima-pantopoleioy/ntomatika" — the RAW slug pair, passed through as the
// chain's native category label. The per-chain map in
// src/lib/native-category-maps.ts translates it to a department.
//
// Lesson learned the hard way: a hardcoded slug→department map here went
// STALE when sklavenitis renamed its taxonomy — unknown slugs silently fell to
// keyword guessing and frozen Μπάρμπα Στάθης surfaced under Φρούτα. Emitting
// the raw slug means an unmapped one now raises an ingest-report warning
// (admin Υγεία tab) instead of rotting silently.
function categoryFromHref(href) {
  if (!href) return null;
  // Since the 2026-12 redesign product links start with /katigories/.
  const parts = href.split('/').filter(Boolean).filter((p, i) => !(i === 0 && p === 'katigories'));
  if (parts.length === 0) return null;
  return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : parts[0];
}

async function fetchPage(pg) {
  const url = `${BASE}?pg=${pg}`;
  const res = await fetchWithBackoff(url, { headers: HEADERS }, { label: `Sklavenitis page ${pg}`, retries: 1 });
  if (!res.ok) throw new Error(`page ${pg} HTTP ${res.status}`);
  return openPage(await res.text());
}

// Every product page of the shop, code → address.
async function productPages() {
  const read = async (url) => {
    const res = await fetchWithBackoff(url, { headers: HEADERS }, { label: 'Sklavenitis sitemap', retries: 1 });
    if (!res.ok) throw new Error(`sitemap HTTP ${res.status}`);
    return [...(await res.text()).matchAll(/<loc>\s*([^<\s]+)/g)].map((m) => m[1]);
  };
  const byCode = new Map();
  for (const part of await read('https://www.sklavenitis.gr/sitemaps/Products/Index/')) {
    await pace(PACE_MS, JITTER_MS);
    for (const url of await read(part)) {
      const code = url.match(/-(\d{4,}[a-z]*)\/?$/)?.[1];
      if (code) byCode.set(code, url);
    }
  }
  return byCode;
}

/** What an item's own page says of its offer, for lib/off-the-list. */
export function readItsPage(html) {
  const page = parseSklavenitisPage(html);
  if (!page) return null;
  const { sku, soldOut, onOffer, price, basePrice } = page;
  return { code: sku, soldOut, item: onOffer ? { price, originalPrice: basePrice, offerType: basePrice ? 'strikethrough' : 'mono' } : null };
}

/** Our offers that the shop's list no longer has, as their own pages have them. */
async function soldOutOffers(listed) {
  const { default: prisma } = await import('../../lib/prisma.ts');
  const rows = await offTheList(prisma, { chain: 'sklavenitis', source: 'web', listed });
  if (!rows.length) return { items: [], warnings: [] };
  try {
    const pages = await productPages();
    return await askTheirPages(rows, {
      addressOf: (code) => pages.get(code) ?? null,
      getPage: async (url) => {
        const res = await fetchWithBackoff(url, { headers: HEADERS }, { label: 'Sklavenitis item page', retries: 1 });
        if (res.status === 404 || res.status === 410) return null;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return openPage(await res.text());
      },
      read: (html) => readItsPage(html),
      wait: () => pace(PACE_MS, JITTER_MS),
    });
  } catch (e) {
    return { items: [], warnings: [`The pages of ${rows.length} offers that left the list could not be asked: ${e.message}`] };
  }
}

// Card parsing lives in lib/sklavenitis-cards (shared with the full catalog;
// rewritten for the 2026-12 redesign, old layout kept as a fallback).
function extractItemsFromHtml(html) {
  return parseSklavenitisCards(html, { site: 'https://www.sklavenitis.gr' }).map((c) => ({
    sku: c.sku,
    name: c.name,
    price: c.price,
    // «Βασική Τιμή» / «Αρχική τιμή» — the regular price the store itself
    // prints beside the offer (null when it prints none).
    originalPrice: c.basePrice,
    unit: c.unit,
    note: saleNote(c),
    href: c.href,
    // 480 px, not the list thumbnail (lib/chain-images, owner 12-03).
    imageUrl: sharpChainImage(c.imageUrl),
  }));
}

function readTotalCount(html) {
  // Since 2026-12: «<span class="seen">30</span> από <span class="remain">2622</span> προϊόντα».
  const now = html.match(/class="remain">\s*([0-9][0-9.]*)\s*</);
  if (now) return wholeNumber(now[1]);
  // Before: "24 από τα 2.895 προϊόντα"
  const m = html.match(/από\s*τα\s*([0-9][0-9.]*)\s*προϊ/);
  return m ? wholeNumber(m[1]) : null;
}

function toOfferItem(raw) {
  return {
    name: raw.name,
    price: raw.price,
    originalPrice: raw.originalPrice ?? null,
    chainItemcode: raw.sku,
    barcode: null,
    brand: null,
    unit: raw.unit,
    // «Το κιλό», «Συσκ. ~1,2kg»: what the price is for (lib/offer-unit).
    description: raw.note,
    category: categoryFromHref(raw.href),
    imageUrl: raw.imageUrl,
    // Since the redesign the store prints «Βασική Τιμή» beside most offers.
    offerType: raw.originalPrice ? 'strikethrough' : 'mono',
  };
}

/**
 * The whole offer list, page by page. The list moves while it is read (an item
 * sells out, the rest slide one place up), so a walk can step over a few: on
 * 2026-12-22 it read 3,256 of 3,284 and 28 live offers were ended. The store
 * states how many it lists, so a short walk is repeated and the walks merged;
 * still short after MAX_WALKS = partial, and a partial read ends no offer. So is one
 * without that number: the last redesign took it from its old place (2026-12-05).
 */
export async function collectOffers({ getPage, limit = Infinity, maxPages = MAX_PAGES, wait = () => pace(PACE_MS, JITTER_MS), log = console.log }) {
  const byCode = new Map();
  let total = null;
  const short = () => total != null && byCode.size < total && byCode.size < limit;

  for (let walk = 1; walk <= MAX_WALKS; walk++) {
    if (walk > 1) {
      log(`   ${byCode.size} of the ${total} the store lists: reading the list again (${walk} of ${MAX_WALKS})`);
      await wait();
    }
    const seen = new Set();
    for (let page = 1; page <= maxPages; page++) {
      const html = await getPage(page);
      if (page === 1) {
        total = readTotalCount(html) ?? total;
        log(`   total reported: ${total ?? '?'} offers`);
      }
      const items = extractItemsFromHtml(html);
      const before = seen.size;
      for (const it of items) {
        seen.add(it.sku);
        if (!byCode.has(it.sku)) byCode.set(it.sku, it);
      }
      if (page % 10 === 0) log(`   page ${page} — unique so far: ${byCode.size}${total ? '/' + total : ''}`);
      // An empty page, or one that repeats this walk, is the end of the list.
      if (seen.size === before) break;
      if (byCode.size >= limit || (total != null && byCode.size >= total)) break;
      // Short page = end, but only when the site gave no total: a card we fail
      // to read makes a full page look short — on 2026-12-07 that ended the run
      // at page 4 with 114 of 2,622 offers.
      if (total == null && items.length < PAGE_SIZE && page > 1) break;
      await wait();
    }
    if (!short()) break;
  }

  const warnings = whyPartial({ read: byCode.size, stated: total, of: 'offers', limit });
  return { items: [...byCode.values()], total, partial: warnings.length > 0, warnings };
}

export async function runSklavenitisAdapter({ dryRun = DRY_RUN, limit = LIMIT } = {}) {
  console.log(`🛒 Sklavenitis adapter${dryRun ? ' (DRY_RUN)' : ''}`);
  console.log(`   max pages: ${MAX_PAGES}, pace: ${PACE_MS}ms + jitter ${JITTER_MS}ms`);

  // sklavenitis.gr (Akamai) 403s datacenter IPs (GitHub Actions, Vercel) but
  // serves residential ones. In CI, PROXY_URL routes the global fetch — page
  // scrapes AND the s1.sklavenitis.gr image-mirror downloads — through a
  // residential proxy. No-op locally / without the secret. See lib/proxy-fetch.mjs.
  const proxy = installProxyFromEnv();
  if (REQUIRE_PROXY && !proxy.enabled) {
    // QUIET SKIP (2026-07-06). The official Sklavenitis path is the Windows
    // scheduled task on the dev PC (owner decision — no paid proxy). CI keeps
    // this job only as a free retry lane if a PROXY_URL secret ever appears.
    // Do NOT record a failed IngestRun here: that kept the admin Υγεία tab
    // permanently 'warn' (last run unhealthy) even when the local task was
    // producing healthy runs. Dead-feed detection is pipeline-health's
    // EXPECTED_FEEDS staleness window (48h), which alarms if the local task
    // stops delivering — the concern the old failed-run record addressed.
    console.log('   REQUIRE_PROXY=1 but PROXY_URL is missing — quiet skip (official path: local Windows task).');
    return { healthOk: true, skipped: true, scrapedItems: 0, matched: 0, errors: 0, warnings: [] };
  }

  const { items: found, partial, warnings } = await collectOffers({ getPage: fetchPage, limit }).catch((e) => {
    if (!(e instanceof SiteClosed)) throw e;
    console.log(`   ${e.message}`);
    return { items: [], partial: true, warnings: [e.message] };
  });

  let offers = found.map(toOfferItem).filter((it) => it && it.name && it.price > 0);
  if (offers.length > limit) offers = offers.slice(0, limit);
  const soldOut = partial ? { items: [], warnings: [] } : await soldOutOffers(new Set(found.map((it) => String(it.sku))));
  offers.push(...soldOut.items);
  console.log(`   ${offers.length} offers ready for ingest`);

  // s1.sklavenitis.gr serves browsers but refuses the Vercel optimizer's
  // datacenter IPs (verified 2026-06-12, same class as AB) — mirror to
  // Supabase and rewrite imageUrl before ingest. No-op without creds.
  let mirrorWarnings = [];
  if (!dryRun) {
    const mirror = await mirrorImages({
      chain: 'sklavenitis',
      items: offers,
      match: (u) => u.includes('sklavenitis.gr'),
      // From the 960 px one; the mirror keeps an 800 px WebP.
      rewrite: photoSource,
      // The offers wait for this: what is not copied by then links the store's 480 px.
      until: Date.now() + 40 * 60_000,
    });
    mirrorWarnings = mirror.warnings;
  }

  const report = await ingestOffers({ chain: 'sklavenitis', source: 'web', items: offers, dryRun, partial, extraWarnings: [...warnings, ...soldOut.warnings, ...mirrorWarnings] });
  printReport(report);
  return report;
}

const isMain = import.meta.url === `file://${process.argv[1]}` ||
  import.meta.url.endsWith(process.argv[1]?.replace(/\\/g, '/'));
if (isMain) {
  runSklavenitisAdapter()
    .then((report) => {
      const probeOk = DRY_RUN && ALLOW_PARTIAL_DRY_RUN && report.scrapedItems > 0 && report.errors === 0;
      if (probeOk && !report.healthOk) {
        console.log('   probe passed despite partial-run health warning (ALLOW_PARTIAL_DRY_RUN=1)');
      }
      process.exit(report.healthOk || probeOk ? 0 : 1);
    })
    .catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
}
