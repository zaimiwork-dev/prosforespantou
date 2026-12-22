// My Market adapter.
//
// Scrapes current offers from mymarket.gr's `/offers?page=N` listing and hands
// them to the shared ingest pipeline. See ./CONTRACT.md.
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
//
// No GTIN is exposed on the listing or product detail page — matching depends on
// the chain-agnostic LLM resolver, same as AB and Sklavenitis.
//
// FRAGILITY: HTML scrape. Any change to the offer-card structure / class names
// can break the extractor. Spot-check the report's "matched + review" counts
// after every workflow run.

import { ingestOffers, printReport } from '../lib/ingest-offers.mjs';
import { mirrorImages } from '../lib/mirror-images.mjs';
import { parseMyMarketCards } from '../lib/mymarket-cards.mjs';
import { envInt, fetchWithBackoff, pace } from '../lib/polite-http.mjs';
import { PER_KILO_NOTE, withUnitNote } from '../../lib/offer-unit.ts';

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

function parseGreekInt(s) {
  if (!s) return null;
  const m = String(s).match(/([0-9][0-9.]*)/);
  if (!m) return null;
  return parseInt(m[1].replace(/\./g, ''), 10);
}

async function fetchPage(pg) {
  const res = await fetchWithBackoff(`${BASE}?page=${pg}`, { headers: HEADERS }, { label: `My Market page ${pg}` });
  if (!res.ok) throw new Error(`page ${pg} HTTP ${res.status}`);
  return res.text();
}

function readTotalCount(html) {
  // "5.276 προϊόντα" with Greek thousands separator.
  const m = html.match(/([0-9][0-9.]*)\s*προϊόντα/);
  return m ? parseGreekInt(m[1]) : null;
}

export function toOfferItem(card) {
  // «ΠΡΟΣΦΟΡΑ» and «-20%» say nothing the before price does not.
  const plain = card.basePrice && /^(?:-?\d+\s*%|προσφορ[άα])$/i.test(card.note ?? '');
  // What the price is for: the kilo, or the pack the store's own kilo price proves.
  const unit = card.perKilo ? PER_KILO_NOTE : card.pack;
  const sticker = plain && unit ? null : card.note;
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
    offerType: card.basePrice ? 'strikethrough' : 'mono',
  };
}

export async function runMyMarketAdapter({ dryRun = DRY_RUN, limit = LIMIT } = {}) {
  console.log(`🛒 My Market adapter${dryRun ? ' (DRY_RUN)' : ''}`);

  const byCode = new Map();
  let totalCount = null;
  let lastNonEmptyPage = 0;
  let partial = false;
  const extraWarnings = [];

  for (let page = 1; page <= MAX_PAGES; page++) {
    let html;
    try {
      html = await fetchPage(page);
    } catch (err) {
      // When the total is an exact multiple of 35 the last page is full, so we
      // ask for one more and mymarket answers 404 (seen 2026-12-20: 6230 listed
      // = 178 full pages). Once the pages already read cover the reported
      // total, that 404 is the end of the list, not a failure.
      if (/HTTP 404/.test(err.message) && totalCount && (page - 1) * PAGE_SIZE >= totalCount) {
        console.log(`\n   page ${page} — 404 after the last full page (${totalCount} listed), stopping`);
        break;
      }
      const warning = `Page ${page} fetch failed (${err.message}); treating run as partial.`;
      console.log(`\n   ${warning}`);
      extraWarnings.push(warning);
      partial = true;
      break;
    }
    if (page === 1) {
      totalCount = readTotalCount(html);
      console.log(`   catalogue size reported: ${totalCount ?? '?'} products (offers are a subset)`);
    }
    const cards = parseMyMarketCards(html).filter((c) => c.onOffer);
    const cardsThisPage = (html.match(/data-product="[0-9]+"/g) || []).length;
    if (cardsThisPage === 0) {
      process.stdout.write(`\r   page ${page} — empty page, stopping       \n`);
      break;
    }
    lastNonEmptyPage = page;

    let added = 0;
    for (const c of cards) if (!byCode.has(c.sku)) { byCode.set(c.sku, c); added++; }
    process.stdout.write(`\r   page ${page} — +${added} offers (page ${cards.length}/${cardsThisPage} on-offer) — total: ${byCode.size}   `);

    if (byCode.size >= limit) break;
    // End of pagination: short page (fewer than PAGE_SIZE cards = last page).
    if (cardsThisPage < PAGE_SIZE && page > 1) break;
    await pace(PACE_MS, JITTER_MS);
  }
  console.log('');
  console.log(`   ${byCode.size} offers across ${lastNonEmptyPage} pages`);

  let offers = [...byCode.values()].map(toOfferItem).filter((it) => it && it.name && it.price > 0);
  if (offers.length > limit) offers = offers.slice(0, limit);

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
      rewrite: (u) => u.replace(/\/images\/styles\/(?:thumbnail|alt_thumbnail|medium)\//, '/images/styles/original/'),
    });
    mirrorWarnings = mirror.warnings;
  }

  const report = await ingestOffers({ chain: 'mymarket', source: 'web', items: offers, dryRun, extraWarnings: [...extraWarnings, ...mirrorWarnings], partial });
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
