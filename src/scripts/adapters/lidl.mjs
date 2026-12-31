// Lidl adapter — structured e-shop OFFERS (replaces the old flyer-OCR pipeline).
//
// We were OCR'ing the weekly leaflet's page images with Groq vision, which
// produced ~15% garbled Greek names (homoglyphs, transliteration). lidl-hellas.gr
// exposes the SAME weekly offers as clean structured data through its product
// search API — real names, prices, dates, own packaging photos. So we drop OCR
// entirely. Shared fetching/pagination lives in ../lib/lidl-eshop.mjs; this file
// is just the OFFER classifier + mapping. See ./CONTRACT.md.
//
// Usage:
//   node src/scripts/adapters/lidl.mjs            # all departments
//   DRY_RUN=1 node src/scripts/adapters/lidl.mjs  # fetch + match, no DB writes
//   LIMIT=N node src/scripts/adapters/lidl.mjs    # smoke test (first N offers)
//   LIDL_CATS=10068374 node ...                   # override category numbers
//
// The printed weekly leaflet has offers the site does not list: ../lib/lidl-paper.mjs
// adds those, in the same list and run.
//
// An offer whose item left the site before its last day stays while its own page has it
// at the same price (../lib/off-the-list). Lidl sells nothing online in Greece, so nothing
// is said about that.
//
// What counts as an OFFER is decided in ../lib/lidl-reading.mjs, by the exact days
// and prices in Lidl's data: a product Lidl has in its shops for some days, or one
// with a crossed-out price or a promotion text («Μόνο για λίγο»). What has not
// begun or is over is none. A price only with Lidl's free app is an offer of type
// 'member' (lib/offer-kinds), labelled wherever it is shown. Full-price products are
// NOT offers; they surface via the catalog track (lidl-catalog.mjs) without a
// discount badge.
//
// chainItemcode is the Lidl productId, so offers auto-link to the Lidl catalog
// Product (lidl-catalog.mjs keys Products by the same id) via ChainProductMapping;
// imageUrl is Lidl's own packaging photo. No Groq / sharp / cheerio / backfill.

// Load env before any module touches process.env (DB url lives in .env.local).
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

import { ingestOffers, printReport } from '../lib/ingest-offers.mjs';
import { mirrorImages } from '../lib/mirror-images.mjs';
import { discoverCategoryNumbers, scrapeAllProducts, productId, productPhoto, productTitle, UA } from '../lib/lidl-eshop.mjs';
import { finishPaper, paperOffers } from '../lib/lidl-paper.mjs';
import { offerNow } from '../lib/lidl-reading.mjs';
import { nameWithPack } from '../lib/lidl-pack.mjs';
import { askTheirPages, offTheList } from '../lib/off-the-list.mjs';
import { envInt, fetchWithBackoff, pace } from '../lib/polite-http.mjs';
import { NOTE_SEPARATOR } from '../../lib/sticker.ts';

const DRY_RUN = process.env.DRY_RUN === '1';
const LIMIT = process.env.LIMIT ? parseInt(process.env.LIMIT, 10) : Infinity;
const PACE_MS = parseInt(process.env.PACE_MS || '500', 10);
const CATS_ENV = (process.env.LIDL_CATS || '').split(',').map((s) => s.trim()).filter(Boolean);

function toOfferItem(p, offer) {
  const title = productTitle(p);
  return {
    name: title && nameWithPack(title, offer.size),
    price: offer.price,
    originalPrice: offer.originalPrice,
    chainItemcode: String(productId(p)),
    barcode: null,
    brand: null,
    category: null, // grid 'category' is the useless literal "A PRODUCT" → keyword-categorize
    imageUrl: productPhoto(p),
    // Absent when Lidl gives no date: the app then shows none.
    validFrom: offer.validFrom?.toISOString(),
    validUntil: offer.validUntil?.toISOString(),
    offerType: offer.offerType,
    // «675ml», «Το κιλό»; «Με Lidl Plus, έως 3 συσκευασίες · 1kg».
    description: [offer.note, offer.size].filter(Boolean).join(NOTE_SEPARATOR) || null,
  };
}

// What only the printed leaflet has. Whatever happens here, the site's offers are saved.
async function readPaper(products, now, wholeSite) {
  const none = { items: [], leaflets: [], known: [], warnings: [], partial: false };
  if (!wholeSite) {
    console.log('   the printed leaflet waits for the next run: without the whole site nobody can say what only it has');
    return none;
  }
  try {
    const { default: prisma } = await import('../../lib/prisma.ts');
    return await paperOffers(prisma, { products, now });
  } catch (e) {
    console.log(`   ❌ the printed leaflet was not read: ${e.stack || e.message}`);
    return { ...none, partial: true, warnings: [`The printed leaflet was not read: ${e.message}`] };
  }
}

/** What an item's own page says of its offer, for lib/off-the-list: its price is all it has. */
export function readItsPage(html, row) {
  for (const m of html.matchAll(/<script[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    let data;
    try { data = JSON.parse(m[1]); } catch { continue; }
    if (data?.['@type'] !== 'Product') continue;
    const price = [data.offers].flat()[0]?.price;
    return { code: String(data.sku), soldOut: false, item: Number(price) === row.price ? { price: row.price } : null };
  }
  return null;
}

/** Our offers that Lidl's site does not list, still in their days and at that price on their own pages. */
async function offTheSite(products) {
  const { default: prisma } = await import('../../lib/prisma.ts');
  const listed = new Set(products.map((p) => String(productId(p))));
  const rows = (await offTheList(prisma, { chain: 'lidl', source: 'leaflet', listed })).filter((r) => r.dated && /^\d+$/.test(r.code));
  return askTheirPages(rows, {
    addressOf: (code) => `https://www.lidl-hellas.gr/p/p${code}`, // goes on to the item's page; to the home page when it is gone
    getPage: async (url) => {
      const res = await fetchWithBackoff(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'el-GR,el;q=0.9' } }, { label: 'Lidl item page', retries: 1 });
      if (res.status === 404 || res.status === 410) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.text();
    },
    read: readItsPage,
    wait: () => pace(envInt('PACE_MS', 500)),
  });
}

export async function collectLidlOffers({ limit = LIMIT } = {}) {
  const now = new Date();

  const cats = await discoverCategoryNumbers(CATS_ENV);
  console.log(`   ${cats.length} category numbers to probe (empties skipped)`);

  const offers = [];
  const counts = { strikethrough: 0, mono: 0, member: 0 };
  const { byId, stats } = await scrapeAllProducts({
    cats,
    pace: PACE_MS,
    onProduct: (p) => {
      const offer = offerNow(p, now);
      if (!offer) return;
      const item = toOfferItem(p, offer);
      if (!item.name) return;
      offers.push(item);
      counts[offer.offerType]++;
    },
  });

  let finalOffers = offers;
  if (finalOffers.length > limit) finalOffers = finalOffers.slice(0, limit);
  console.log(`   ${stats.catsWithProducts} categories had products, ${stats.unique} unique products seen`);
  console.log(`   ${finalOffers.length} current offers (strikethrough=${counts.strikethrough} mono=${counts.mono}, only with Lidl Plus=${counts.member})`);

  // A throttled scrape is a PARTIAL scrape — record it so the run is flagged and
  // (via ingest-offers' size check) stale offers aren't wrongly deactivated.
  const extraWarnings = [];
  const wholeSite = !stats.throttledCats && !stats.incompleteCats;
  if (!wholeSite) {
    extraWarnings.push(
      `Lidl API throttled: ${stats.throttledCats} categories unreadable, ${stats.incompleteCats} cut short — ` +
      `this run is partial. Re-run later; stale offers will NOT be deactivated.`
    );
    console.log(`   ⚠️ ${extraWarnings[0]}`);
  }

  if (process.env.LIDL_DEBUG) {
    console.log('\n   sample offers:');
    for (const o of finalOffers.slice(0, 12)) {
      const d = `${o.validFrom?.slice(0, 16) ?? '-'}→${o.validUntil?.slice(0, 16) ?? '-'}`;
      console.log(`   ${o.offerType.padEnd(13)} ${String(o.price).padStart(6)} was=${String(o.originalPrice ?? '').padStart(5)}  ${d}  img=${o.imageUrl ? 'Y' : 'N'}  ${o.name}`);
    }
  }

  const paper = await readPaper([...byId.values()], now, wholeSite);
  paper.items = paper.items.slice(0, limit);
  const gone = wholeSite && !Number.isFinite(limit) ? await offTheSite([...byId.values()]) : { items: [], warnings: [] };
  // What the printed leaflet still has is among the paper's items already.
  const printed = new Set(paper.items.map((it) => it.chainItemcode));
  const items = [...finalOffers, ...paper.items, ...gone.items.filter((it) => !printed.has(it.chainItemcode))];
  return { items, paper, partial: !wholeSite || paper.partial, warnings: [...extraWarnings, ...paper.warnings, ...gone.warnings] };
}

export async function runLidlAdapter({ dryRun = DRY_RUN, limit = LIMIT } = {}) {
  console.log(`🛒 Lidl adapter (structured e-shop offers)${dryRun ? ' — DRY_RUN' : ''}`);
  const collected = await collectLidlOffers({ limit });
  let { items: finalOffers, partial } = collected;
  const extraWarnings = [...collected.warnings];

  // A copy of each photo in our own storage, so that it survives when Lidl's address
  // of it changes. Changes item.imageUrl in place; what the catalogue already copied
  // is used again. Without the storage's keys the originals stay, with a warning.
  if (!dryRun) {
    const mirror = await mirrorImages({
      chain: 'lidl', items: finalOffers,
      match: (u) => u.includes('assets.schwarz') || u.includes('lidl-hellas.gr'),
      maxNew: 500, paceMs: 60,
    });
    extraWarnings.push(...mirror.warnings);
  }
  if (collected.paper.items.length && !process.env.CAPTURE_DIR) {
    try {
      const { default: prisma } = await import('../../lib/prisma.ts');
      await finishPaper(prisma, collected.paper, { dryRun });
    } catch (e) {
      // Without a product record they would only fill the review list.
      console.log(`   ❌ the printed leaflet's own offers wait for the next run: ${e.stack || e.message}`);
      extraWarnings.push(`The printed leaflet's own offers were not saved: ${e.message}`);
      finalOffers = finalOffers.filter((o) => !o.printed);
      partial = true;
    }
  }

  // showUnmatched ON: names/prices/images are clean structured data, safe to
  // publish even before a Product match. chainItemcode is the Lidl productId, so
  // anything the catalog already ingested links straight through.
  const report = await ingestOffers({ chain: 'lidl', source: 'leaflet', items: finalOffers.map(({ aisle: _, printed: __, ...item }) => item), dryRun, showUnmatched: true, extraWarnings, partial });
  printReport(report);
  return report;
}

const isMain = import.meta.url === `file://${process.argv[1]}` ||
  import.meta.url.endsWith(process.argv[1]?.replace(/\\/g, '/'));
if (isMain) {
  runLidlAdapter()
    .then((report) => process.exit(report.healthOk ? 0 : 1))
    .catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
}
