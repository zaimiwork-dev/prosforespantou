// ΑΒ's paper leaflets → offers, every day, by an ordinary program (2026-12-23;
// the owner wants the app not to depend on AI). ab.gr shows only part of what its
// leaflet has on offer: of 275 offers on 23 December it had 29.
//
//   node src/scripts/ab-leaflet.mjs      DRY_RUN=1: prints them, writes nothing
//
//   1. ab.gr/promotions/leaflet lists the leaflets of these weeks; each is a PDF
//      with real text (lib/pdf-page).
//   2. lib/ab-leaflet reads every page. A leaflet whose own numbers do not hold
//      together is not used, the run says so and ends no offer.
//   3. lib/ab-leaflet-items makes the offers of today: an item of ab.gr where it
//      has the same one, else the leaflet's own words.
//   4. An offer without a photo gets its picture out of the PDF (R2).
//   5. ingestCatalog gives what ab.gr does not sell (food by the kilo, a few
//      packs) products of its own, ingestOffers writes the offers, source 'leaflet'.
//
// The files are read again every day on purpose: offers start and end within the
// leaflet's weeks, ΑΒ corrects its electronic leaflet, and «ελέγχθηκε» must be true.
// Runs after the catalogue (its prices prove which item an offer is).
//
// dotenv first (ESM hoist trap): the ingest modules import prisma.
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import crypto from 'node:crypto';
import { categorizeForChain } from '../lib/categories.ts';
import { PER_KILO_NOTE } from '../lib/offer-unit.ts';
import { placeByAisles } from '../lib/shelf-aisles.ts';
import { departmentOf } from '../lib/shelf-department.ts';
import { coverDates, leafletLinks, pdfLink, readPage, troublesOf } from './lib/ab-leaflet.mjs';
import { OWN_CODE, speller, toItems } from './lib/ab-leaflet-items.mjs';
import { indexItems } from './lib/ab-leaflet-match.mjs';
import { cutPhoto, picturesOf } from './lib/ab-leaflet-photos.mjs';
import { ingestCatalog } from './lib/ingest-catalog.mjs';
import { ingestOffers, printReport, withDbRetry } from './lib/ingest-offers.mjs';
import { isMirroredUrl } from './lib/mirror-images.mjs';
import { openPdf } from './lib/pdf-page.mjs';
import { fetchWithBackoff } from './lib/polite-http.mjs';
import { makeR2Backend } from './lib/r2-storage.mjs';
import { similarDepartments } from './lib/similar-department.mjs';
import { storePhoto } from './lib/store-photo.mjs';

const DRY_RUN = process.env.DRY_RUN === '1';
const PAGE = 'https://www.ab.gr/promotions/leaflet';
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
  'Accept-Language': 'el-GR,el;q=0.9',
};

async function download(url, label) {
  const res = await fetchWithBackoff(url, { headers: HEADERS }, { label, timeoutMs: 90_000 });
  if (!res.ok) throw new Error(`${label}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

// One leaflet with everything printed in it, or an error that says why its
// offers cannot be used.
async function readLeaflet(link, name) {
  const file = pdfLink((await download(link, name)).toString('utf8'));
  if (!file) throw new Error(`no PDF at ${link}`);
  const pdf = await openPdf(await download(file, `${name}.pdf`));
  const pages = Array.from({ length: pdf.pageCount }, (_, i) => pdf.readPage(i + 1));
  const read = pages.map(readPage);
  const leaflet = { name, pdf, pages, dates: coverDates(pages[0]), offers: read.flatMap((r) => r.offers), left: read.flatMap((r) => r.left) };
  console.log(`   ${name}: ${pages.length} pages, ${leaflet.dates ?? 'no dates'}, ${leaflet.offers.filter((o) => o.kind === 'offer').length} offers`);
  const troubles = troublesOf(leaflet);
  if (!troubles.length) return leaflet;
  pdf.close();
  throw new Error(troubles.join('; '));
}

// Every item ab.gr sells, with what it asks for it today.
async function abItems(prisma) {
  const known = await withDbRetry('ΑΒ items', () => prisma.$queryRaw`
    WITH now_price AS (
      SELECT DISTINCT ON (product_id, chain_itemcode) product_id, chain_itemcode, price
      FROM price_snapshots
      WHERE supermarket = 'ab' AND kind = 'normal' AND last_seen_at > now() - interval '3 days'
      ORDER BY product_id, chain_itemcode, recorded_at DESC)
    SELECT m.chain_itemcode AS code, coalesce(m.item_name, p.name) AS name, m.aisle, p.browse_cat AS cat, p.browse_sub AS sub,
      -- a price without an item code (older rows) is this item's only when the product has no other
      coalesce(own.price, CASE WHEN count(*) OVER (PARTITION BY m.product_id) = 1 THEN old.price END) AS price
    FROM chain_product_mappings m
    JOIN products p ON p.id = m.product_id
    LEFT JOIN now_price own ON own.product_id = m.product_id AND own.chain_itemcode = m.chain_itemcode
    LEFT JOIN now_price old ON old.product_id = m.product_id AND old.chain_itemcode IS NULL
    WHERE m.supermarket = 'ab' AND NOT starts_with(m.chain_itemcode, ${OWN_CODE})`);
  const live = await withDbRetry('ΑΒ offers', () => prisma.discount.findMany({
    where: { supermarket: 'ab', isActive: true, validUntil: { gt: new Date() }, chainItemcode: { not: null } },
    select: { chainItemcode: true, source: true, discountedPrice: true, offerType: true },
  }));
  const from = (source) => new Map(live.filter((d) => d.source === source).map((d) => [d.chainItemcode, d]));
  const web = from('web');
  const paper = from('leaflet');
  const shelf = from('shelf'); // its price is not among the regular ones above
  return known.map(({ code, name, aisle, cat, sub, price }) => {
    const offer = web.get(code);
    const leafletPrice = paper.get(code)?.discountedPrice ?? null;
    return {
      code, name, aisle,
      department: departmentOf(cat, sub, categorizeForChain('ab', name, aisle).dept),
      prices: [price, offer?.discountedPrice, shelf.get(code)?.discountedPrice, leafletPrice].filter((p) => p > 0),
      webPrice: offer && offer.offerType !== 'points' ? offer.discountedPrice : null,
      leafletPrice,
    };
  });
}

// ΑΒ's own photo when we already keep it, else the product's (`imageUrl` stays
// null), else the picture in the leaflet. www.ab.gr shows its photos to nobody
// outside its own site.
async function addPhotos(prisma, items, leaflets) {
  const codes = items.map((i) => i.chainItemcode);
  const rows = await withDbRetry('photos', () => prisma.$queryRaw`
    SELECT m.chain_itemcode AS code, p.image_url AS product, (
      SELECT d.image_url FROM discounts d
      WHERE d.supermarket = 'ab' AND d.source = 'web' AND d.chain_itemcode = m.chain_itemcode AND d.image_url IS NOT NULL
      ORDER BY d.updated_at DESC LIMIT 1) AS offer
    FROM chain_product_mappings m JOIN products p ON p.id = m.product_id
    WHERE m.supermarket = 'ab' AND m.chain_itemcode = ANY(${codes})`);
  const known = new Map(rows.map((r) => [r.code, r]));
  const kept = new Map((await withDbRetry('kept photos', () => prisma.discount.findMany({
    where: { supermarket: 'ab', source: 'leaflet', chainItemcode: { in: codes } }, select: { chainItemcode: true, imageUrl: true },
  }))).map((d) => [d.chainItemcode, d.imageUrl]));
  const storage = DRY_RUN ? null : makeR2Backend();
  const count = { own: 0, product: 0, cut: 0, uploaded: 0, none: 0, failed: 0 };
  for (const item of items) {
    const { offer, product } = known.get(item.chainItemcode) ?? {};
    if (isMirroredUrl(offer)) { item.imageUrl = offer; count.own++; continue; }
    if (product && !product.includes('www.ab.gr')) { count.product++; continue; }
    const { printed } = item;
    const leaflet = leaflets.find((l) => l.name === printed.leaflet);
    const page = leaflet.pages[printed.page - 1];
    const mates = leaflet.offers.filter((o) => o.page === printed.page && o.card === printed.card);
    const pictures = picturesOf(page.images, printed.card, mates)[mates.findIndex((o) => o.nameBox === printed.nameBox)];
    if (!pictures) { count.none++; continue; }
    try {
      const jpg = await cutPhoto(leaflet.pdf, page, pictures);
      count.cut++;
      if (!storage) continue;
      // The name carries the photo's own print: the same picture is not sent again.
      const key = `ab/leaflet-${item.chainItemcode}-${crypto.createHash('sha1').update(jpg).digest('hex').slice(0, 10)}.jpg`;
      const url = storage.publicUrlFor(key);
      if (kept.get(item.chainItemcode) !== url) { await storePhoto(storage, key, jpg, 'image/jpeg'); count.uploaded++; }
      item.imageUrl = url;
    } catch (e) {
      if (++count.failed <= 3) console.log(`   photo of «${item.name}» failed: ${e.message}`);
    }
  }
  console.log(`   photos: ${count.own} ΑΒ's own, ${count.product} of the product, ${count.cut} cut from the leaflet (${count.uploaded} new${storage ? '' : ', nothing uploaded'}), ${count.none} without, ${count.failed} failed`);
}

// The app's shelves hold products, so what ab.gr does not sell gets one by the
// leaflet's own code. Our department stands for its aisle: a pork roll with
// chestnuts is no nut (lib/shelf-aisles).
async function addProducts(items) {
  const own = items.filter((i) => !i.onSite);
  if (!own.length) return;
  await ingestCatalog({
    chain: 'ab',
    sourceLabel: 'leaflet-items',
    dryRun: DRY_RUN,
    items: own.map(({ chainItemcode, name, price, imageUrl, category, printed }) => ({
      chainItemcode, name, price, imageUrl,
      baseline: false, // an offer's price is no shelf price
      aisle: category,
      place: placeByAisles(name, categorizeForChain('ab', name, category).dept, category ? [{ store: 'ab', aisle: category }] : [], new Map()),
      ...(printed.loose ? { unitInfo: PER_KILO_NOTE, unitStated: true } : {}),
    })),
  });
}

async function run() {
  console.log(`🗞️ ΑΒ's paper leaflets${DRY_RUN ? ' (DRY_RUN)' : ''}`);
  const links = leafletLinks((await download(PAGE, 'ab.gr leaflet page')).toString('utf8'));
  if (!links.length) throw new Error(`no leaflet is listed on ${PAGE}`);
  const leaflets = [];
  const failed = [];
  for (const link of links) {
    const name = new URL(link).pathname.split('/')[2];
    try {
      leaflets.push(await readLeaflet(link, name));
    } catch (e) {
      failed.push(`Leaflet «${name}» was not used: ${e.message}`);
      console.log(`   ❌ ${failed.at(-1)}`);
    }
  }
  if (!leaflets.length) throw new Error('no leaflet could be read');

  const { default: prisma } = await import('../lib/prisma.ts');
  const known = await abItems(prisma);
  const { items, left, later, onWeb } = toItems(leaflets.flatMap((l) => l.offers.map((o) => ({ ...o, leaflet: l.name }))), {
    index: indexItems(known.filter((i) => i.prices.length)),
    spell: speller(known.map((i) => i.name)),
    similar: similarDepartments(known.filter((i) => i.department !== 'Άλλο')),
    now: new Date(),
    dates: Object.fromEntries(leaflets.map((l) => [l.name, l.dates])),
  });
  left.push(...leaflets.flatMap((l) => l.left.map((x) => ({ ...x, leaflet: l.name, name: x.seen ?? '?' }))));
  const onSite = items.filter((i) => i.onSite).length;
  const loose = items.filter((i) => i.printed.loose).length;
  console.log(`   ${items.length} offers today: ${onSite} are items of ab.gr, ${loose} by the kilo, ${items.length - onSite - loose} others; ${onWeb} more are on ab.gr's own offers; ${later} start later or are over; ${left.length} left out`);
  for (const l of left) console.log(`   left out: ${l.leaflet} p. ${l.page}, «${l.name}» ${l.price} €: ${l.why}`);
  if (!items.length) {
    // Between two leaflets: the old offers have ended on their own dates.
    console.log('   nothing holds today');
    process.exit(failed.length ? 1 : 0);
  }
  await addPhotos(prisma, items, leaflets);
  for (const l of leaflets) l.pdf.close();
  if (DRY_RUN) {
    for (const i of items) console.log(`   ${i.printed.leaflet} p. ${i.printed.page} | ${i.name} | ${i.price.toFixed(2)}${i.originalPrice ? ` από ${i.originalPrice.toFixed(2)}` : ''} | ${i.description ?? '-'} | ${i.category} | έως ${i.validUntil.slice(0, 10)} | ${i.onSite ?? '-'}`);
  }

  await addProducts(items);
  const report = await ingestOffers({
    chain: 'ab',
    source: 'leaflet',
    items: items.map(({ onSite: _, printed: __, ...item }) => item),
    dryRun: DRY_RUN,
    // Every page was read, so the list is complete: what is not in it has ended.
    siteTotal: items.length,
    partial: failed.length > 0,
    extraWarnings: [...failed, ...(left.length ? [`${left.length} printed price(s) were left out, see the log.`] : [])],
  });
  printReport(report);
  process.exit(report.healthOk ? 0 : 1);
}

run().catch((e) => { console.error(`❌ ${e.stack || e.message}`); process.exit(1); });
