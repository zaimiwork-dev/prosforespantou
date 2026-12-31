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
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { fetchLeaflets, getCred } from './adapters/masoutis.mjs';
import { withDbRetry } from './lib/ingest-offers.mjs';
import { OWN_CODE, toItems, toShelve } from './lib/paper-items.mjs';
import { addPhotos, placeItems, sayLeft, shopItems, writePaper } from './lib/paper-job.mjs';
import { athensDay, leafletPage, leafletsOf, readKey, readingOf, withoutPrices } from './lib/paper-leaflet.mjs';
import { indexShop } from './lib/paper-online.mjs';
import { cutOut, photosOf } from './lib/paper-photo.mjs';
import { PAGE_WIDTH } from './lib/paper-readings.mjs';
import { lexicon } from './lib/paper-words.mjs';
import { fetchWithBackoff } from './lib/polite-http.mjs';
import { makeR2Backend } from './lib/r2-storage.mjs';

const DRY_RUN = process.env.DRY_RUN === '1';
const CHAIN = 'masoutis';

/** The file with what was read of a leaflet: from R2, or a folder here for a rehearsal. */
const keptFile = async (leaflet, storage) => (process.env.READ_DIR
  ? fs.readFileSync(path.join(process.env.READ_DIR, `paper-${leaflet.id}.json`))
  : (await storage.download(readKey(leaflet))).bytes);

/** The words the stores use, for «is this a name?». */
const allNames = (prisma) => withDbRetry('names', () => prisma.$queryRaw`SELECT name FROM products`).then((rows) => rows.map((r) => r.name));

/** One page's photos, cut out of its picture. */
const cutter = (leaflets) => async (id, n, some) => {
  const leaflet = leaflets.find((l) => l.id === id);
  const printed = leaflet.pages.find((p) => p.page === n).items;
  const local = process.env.PAGES_DIR && path.join(process.env.PAGES_DIR, `${id}-${n}.jpg`);
  const res = local ? null : await fetchWithBackoff(leafletPage(leaflet, n), {}, { label: `page ${n}`, timeoutMs: 60_000 });
  if (res && !res.ok) throw new Error(`HTTP ${res.status}`);
  const { data, info } = await sharp(local ? fs.readFileSync(local) : Buffer.from(await res.arrayBuffer())).resize({ width: PAGE_WIDTH }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const page = { data, width: info.width, height: info.height };
  const photos = photosOf(page, printed, printed.flatMap((p) => (p.unit ? [p.unit.b] : [])));
  const cut = new Map();
  for (const i of some) {
    const photo = photos.get(i.printed.item);
    if (!photo) continue;
    const own = cutOut(page, photo);
    cut.set(i, await sharp(own.data, { raw: { width: own.width, height: own.height, channels: 3 } })
      .resize({ width: 560, height: 560, fit: 'contain', background: '#fff', kernel: 'lanczos3' })
      .extend({ top: 20, bottom: 20, left: 20, right: 20, background: '#fff' }).jpeg({ quality: 88 }).toBuffer());
  }
  return cut;
};

/** What to ask about these items and the rest of their pages to find the shelves. */
function askShelves(items, leaflets) {
  const mine = new Set(items.map((i) => i.printed.item));
  const pages = new Set(items.map((i) => `${i.printed.leaflet} ${i.printed.page}`));
  return {
    asked: items.map((i) => toShelve(i.printed.item, `${i.printed.leaflet} ${i.printed.page}`)),
    mates: leaflets.flatMap((l) => l.pages.filter((p) => pages.has(`${l.id} ${p.page}`)).flatMap((p) => p.items.filter((i) => i.text && !i.unsure.length && !mine.has(i)).map((i) => toShelve(i, `${l.id} ${p.page}`)))),
  };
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
      const read = await readingOf(l, () => keptFile(l, storage));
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
  const shop = await shopItems(prisma, CHAIN, OWN_CODE);
  const lex = lexicon(await allNames(prisma));
  const { items, left, later, onWeb } = toItems(leaflets, { shop: indexShop(shop), known: lex.known, now });
  console.log(`   ${items.length} offers only on paper; ${onWeb} more are on the site; ${later} begin later or are over; ${left.length} left out:`);
  sayLeft(left);
  if (!items.length) { console.log('   nothing holds today'); process.exit(failed.length ? 1 : 0); }
  const { asked, mates } = askShelves(items, leaflets);
  await placeItems(prisma, CHAIN, items, asked, mates);
  await addPhotos(prisma, CHAIN, items, { storage, dryRun: DRY_RUN, cut: cutter(leaflets) });
  const report = await writePaper({ chain: CHAIN, items, failed, left, dryRun: DRY_RUN });
  process.exit(report.healthOk ? 0 : 1);
}

run().catch((e) => { console.error(`❌ ${e.stack || e.message}`); process.exit(1); });
