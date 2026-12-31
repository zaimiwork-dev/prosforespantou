// What only Μασούτης' paper leaflet has on offer → offers in the app, every day, by an
// ordinary program (2026-12-31). The leaflet is pictures, and its site shows only part of it:
// of 830 offers read in «Φυλλάδιο Δεκεμβρίου Β'», 115 are certain and nowhere on the site.
//
//   node src/scripts/masoutis-paper.mjs      DRY_RUN=1: prints them, writes nothing
//   READ_DIR: take paper-<id>.json (paper-read.mjs, DRY_RUN) from there instead of R2.
//   PAGES_DIR: the pages too (<id>-<page>.jpg). PHOTOS_DIR: with DRY_RUN, the cut photos go there.
//
//   1. masoutis.gr says which leaflets hold now, with their days.
//   2. paper-read.mjs has read each one once (Windows, on GitHub) and kept what is printed.
//      A leaflet not read yet, or not read cleanly, is not used: the run says so and ends no offer.
//   3. lib/paper-items keeps what is certain and what the site does not have.
//   4. A new offer gets its photo out of the page (lib/paper-photo, R2), or none.
//   5. ingestCatalog gives them products of their own, ingestOffers writes the offers,
//      source 'paper' ('leaflet' is the list of leaflet offers on the site).
//
// Every day although the pictures stay the same: the site may put an item up, and then its own
// price is the one to show. Runs after the catalogue.
//
// dotenv first (ESM hoist trap): the ingest modules import prisma.
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { categorizeForChain } from '../lib/categories.ts';
import { PER_KILO_NOTE } from '../lib/offer-unit.ts';
import { placeByAisles, shelfAisle } from '../lib/shelf-aisles.ts';
import { fetchLeaflets, getCred } from './adapters/masoutis.mjs';
import { NO_SHELF, shelvesOf } from './lib/dm-shelves.mjs';
import { ingestCatalog } from './lib/ingest-catalog.mjs';
import { ingestOffers, printReport, withDbRetry } from './lib/ingest-offers.mjs';
import { OWN_CODE, toItems, toShelve } from './lib/paper-items.mjs';
import { athensDay, leafletPage, leafletsOf, readKey, withoutPrices } from './lib/paper-leaflet.mjs';
import { indexShop } from './lib/paper-online.mjs';
import { cutOut, photosOf } from './lib/paper-photo.mjs';
import { PAGE_WIDTH } from './lib/paper-readings.mjs';
import { lexicon } from './lib/paper-words.mjs';
import { fetchWithBackoff } from './lib/polite-http.mjs';
import { makeR2Backend } from './lib/r2-storage.mjs';
import { similarShelves, standOn } from './lib/shelves-elsewhere.mjs';

const DRY_RUN = process.env.DRY_RUN === '1';
const CHAIN = 'masoutis';

/** What was read of a leaflet, or an error that says why its offers cannot be used. */
async function readingOf(leaflet, storage) {
  const kept = process.env.READ_DIR && path.join(process.env.READ_DIR, `paper-${leaflet.id}.json`);
  let file = null;
  try { file = kept ? fs.readFileSync(kept) : await storage.download(readKey(leaflet)); } catch { throw new Error('it has not been read yet'); }
  const read = JSON.parse(file.toString('utf8'));
  if (read.troubles.length) throw new Error(`it was not read cleanly: ${read.troubles.join('; ')}`);
  // The days are the store's of today, not those of the day it was read.
  return { ...read, ...leaflet };
}

/** Everything Μασούτης' site sells, and what it asked for it lately. */
async function shopItems(prisma) {
  const items = await withDbRetry('the shop', () => prisma.$queryRaw`
    SELECT m.chain_itemcode AS code, coalesce(m.item_name, p.name) AS name, m.product_id AS pid
    FROM chain_product_mappings m JOIN products p ON p.id = m.product_id
    WHERE m.supermarket = ${CHAIN} AND NOT starts_with(m.chain_itemcode, ${OWN_CODE})`);
  const paid = await withDbRetry('its prices', () => prisma.$queryRaw`
    SELECT product_id AS pid, price::float AS price FROM price_snapshots
    WHERE supermarket = ${CHAIN} AND (recorded_at > now() - interval '30 days' OR last_seen_at > now() - interval '21 days')
    UNION SELECT product_id, discounted_price::float FROM discounts
    WHERE supermarket = ${CHAIN} AND is_active AND source <> 'paper' AND product_id IS NOT NULL`);
  const prices = new Map();
  for (const { pid, price } of paid) (prices.get(pid) ?? prices.set(pid, []).get(pid)).push(price);
  return items.map((i) => ({ ...i, prices: prices.get(i.pid) ?? [] }));
}

/** The shelf in the app: where all the stores keep what is called alike, and what else is on that page. */
async function placeItems(prisma, items, leaflets) {
  const mine = new Set(items.map((i) => i.printed.item));
  const pages = new Set(items.map((i) => `${i.printed.leaflet} ${i.printed.page}`));
  const mates = leaflets.flatMap((l) => l.pages.filter((p) => pages.has(`${l.id} ${p.page}`)).flatMap((p) => p.items.filter((i) => i.text && !i.unsure.length && !mine.has(i)).map((i) => toShelve(i, `${l.id} ${p.page}`))));
  const shelves = shelvesOf([...items.map((i) => toShelve(i.printed.item, `${i.printed.leaflet} ${i.printed.page}`)), ...mates], { own: [], similar: await similarShelves(prisma, null) });
  items.forEach((item, k) => {
    standOn(CHAIN, item, shelves[k]);
    // «Εκπαιδευτικό σκυλάκι FISHER PRICE» on a page of toys is nothing for a dog.
    if (shelves[k] === NO_SHELF && item.category === 'Είδη Κατοικιδίων') item.category = shelfAisle(null);
  });
}

/** The words the stores use, for «is this a name?». */
const allNames = (prisma) => withDbRetry('names', () => prisma.$queryRaw`SELECT name FROM products`).then((rows) => rows.map((r) => r.name));

/** A photo once for every new offer; without a clean one there is none. */
async function addPhotos(prisma, items, leaflets, storage) {
  const rows = await withDbRetry('kept photos', () => prisma.discount.findMany({
    where: { supermarket: CHAIN, source: 'paper', chainItemcode: { in: items.map((i) => i.chainItemcode) } }, select: { chainItemcode: true, imageUrl: true },
  }));
  const kept = new Map(rows.map((r) => [r.chainItemcode, r.imageUrl]));
  for (const i of items) i.imageUrl = kept.get(i.chainItemcode) ?? null;
  const fresh = items.filter((i) => !kept.has(i.chainItemcode));
  const count = { cut: 0, none: 0, failed: 0 };
  const pages = new Map();
  for (const i of fresh) { const k = `${i.printed.leaflet} ${i.printed.page}`; pages.set(k, [...(pages.get(k) ?? []), i]); }
  for (const [k, some] of pages) {
    const [id, n] = k.split(' ');
    const leaflet = leaflets.find((l) => l.id === id);
    const printed = leaflet.pages.find((p) => p.page === Number(n)).items;
    try {
      const local = process.env.PAGES_DIR && path.join(process.env.PAGES_DIR, `${id}-${n}.jpg`);
      const res = local ? null : await fetchWithBackoff(leafletPage(leaflet, n), {}, { label: `page ${n}`, timeoutMs: 60_000 });
      if (res && !res.ok) throw new Error(`HTTP ${res.status}`);
      const { data, info } = await sharp(local ? fs.readFileSync(local) : Buffer.from(await res.arrayBuffer())).resize({ width: PAGE_WIDTH }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const page = { data, width: info.width, height: info.height };
      const photos = photosOf(page, printed, printed.flatMap((p) => (p.unit ? [p.unit.b] : [])));
      for (const i of some) {
        const photo = photos.get(i.printed.item);
        if (!photo) { count.none++; continue; }
        const own = cutOut(page, photo);
        const jpg = await sharp(own.data, { raw: { width: own.width, height: own.height, channels: 3 } })
          .resize({ width: 560, height: 560, fit: 'contain', background: '#fff', kernel: 'lanczos3' })
          .extend({ top: 20, bottom: 20, left: 20, right: 20, background: '#fff' }).jpeg({ quality: 88 }).toBuffer();
        count.cut++;
        if (DRY_RUN && process.env.PHOTOS_DIR) fs.writeFileSync(path.join(process.env.PHOTOS_DIR, `${i.chainItemcode}.jpg`), jpg);
        if (!storage || DRY_RUN) continue;
        const key = `${CHAIN}/${i.chainItemcode}-${crypto.createHash('sha1').update(jpg).digest('hex').slice(0, 10)}.jpg`;
        await storage.upload(key, jpg, 'image/jpeg');
        i.imageUrl = storage.publicUrlFor(key);
      }
    } catch (e) {
      count.failed += some.length;
      if (count.failed <= 3) console.log(`   photos of page ${n} failed: ${e.message}`);
    }
  }
  console.log(`   photos: ${items.length - fresh.length} looked at before, ${count.cut} cut from the pages${DRY_RUN ? ' (nothing uploaded)' : ''}, ${count.none} without, ${count.failed} failed`);
}

async function run() {
  console.log(`📰 Μασούτης' picture leaflets${DRY_RUN ? ' (DRY_RUN)' : ''}`);
  const now = new Date();
  const listed = leafletsOf(await fetchLeaflets(await getCred()), athensDay(now)).filter((l) => l.from <= athensDay(now));
  if (!listed.length) { console.log('   no leaflet holds today'); process.exit(0); }
  const storage = makeR2Backend();
  if (!storage && !process.env.READ_DIR) throw new Error('no R2 keys: the readings are kept there');
  const leaflets = [];
  const failed = [];
  for (const l of listed) {
    try {
      const read = await readingOf(l, storage);
      console.log(`   ${l.id} «${l.title}» ${l.from} to ${l.to}: ${withoutPrices(read) ? 'prints no prices' : `${read.pages.flatMap((p) => p.items).length} prices, read on ${read.readAt.slice(0, 10)}`}`);
      if (!withoutPrices(read)) leaflets.push(read);
    } catch (e) {
      failed.push(`Leaflet «${l.title}» (${l.id}) was not used: ${e.message}`);
      console.log(`   ❌ ${failed.at(-1)}`);
    }
  }
  // The offers of a leaflet that is over have ended on their own dates.
  if (!leaflets.length) { console.log('   no offers to add today'); process.exit(failed.length ? 1 : 0); }

  const { default: prisma } = await import('../lib/prisma.ts');
  const shop = await shopItems(prisma);
  // Without the shop everything would look as if only the leaflet had it.
  if (shop.length < 5000 || shop.filter((i) => i.prices.length).length < 3000) throw new Error(`only ${shop.length} items of the shop are known, ${shop.filter((i) => i.prices.length).length} with a price`);
  const lex = lexicon(await allNames(prisma));
  const { items, left, later, onWeb } = toItems(leaflets, { shop: indexShop(shop), known: lex.known, now });
  const why = {};
  for (const l of left) { const k = l.why.replace(/:.*/, ''); why[k] = (why[k] ?? 0) + 1; }
  console.log(`   ${items.length} offers only on paper; ${onWeb} more are on the site; ${later} begin later or are over; ${left.length} left out:`);
  for (const [k, n] of Object.entries(why).sort((a, b) => b[1] - a[1])) console.log(`      ${n} × ${k}`);
  if (process.env.SHOW_LEFT) for (const l of left) console.log(`   left out: p. ${l.page}, «${l.name}» ${l.price} €: ${l.why}`);
  if (!items.length) { console.log('   nothing holds today'); process.exit(failed.length ? 1 : 0); }
  await placeItems(prisma, items, leaflets);
  await addPhotos(prisma, items, leaflets, storage);
  if (DRY_RUN) for (const i of items) console.log(`   p. ${i.printed.page} | ${i.name} | ${i.price.toFixed(2)}${i.originalPrice ? ` από ${i.originalPrice.toFixed(2)}` : ''} | ${i.description ?? '-'} | ${i.category} | ${i.aisle ?? '-'} | ${i.validFrom.slice(0, 10)} έως ${i.validUntil.slice(0, 10)}`);

  await ingestCatalog({
    chain: CHAIN,
    sourceLabel: 'paper-items',
    dryRun: DRY_RUN,
    items: items.map(({ chainItemcode, price, imageUrl, category, aisle, printed }) => ({
      chainItemcode, name: printed.name, price, imageUrl,
      baseline: false, // an offer's price is no shelf price
      aisle,
      place: placeByAisles(printed.name, categorizeForChain(CHAIN, printed.name, category).dept, aisle ? [{ store: CHAIN, aisle }] : [], new Map()),
      ...(printed.kilo ? { unitInfo: PER_KILO_NOTE, unitStated: true } : {}),
    })),
  });
  const report = await ingestOffers({
    chain: CHAIN,
    source: 'paper',
    items: items.map(({ printed: _, aisle: __, ...item }) => item),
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
