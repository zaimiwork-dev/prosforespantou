// What only Γαλαξίας' printed leaflet has on offer → offers in the app, every day, by an ordinary
// program (2026-12-31). Its shop shows its own offers, not the leaflet: of 401 prices printed in
// «Χρυσές Τιμές» 14-31/12, 54 are certain and nowhere in the shop (Dewar's, Bacardi, beer packs).
//
//   node src/scripts/galaxias-paper.mjs      DRY_RUN=1: prints them, writes nothing
//   SHOW_LEFT=1: every price left out, and why. PHOTOS_DIR: with DRY_RUN, the cut photos go there.
//
//   1. The shop's own list says which leaflets hold now; each is a PDF.
//   2. lib/galaxias-leaflet reads it (its prices and names are real text). One that was not
//      really read is not used: the run says so and ends no offer.
//   3. lib/galaxias-paper keeps what is certain and what the shop does not have, and only from a
//      leaflet whose prices the shop still asks (the toys were cut again after Christmas).
//   4. A new offer gets its photo out of the PDF (lib/galaxias-photos, R2), or none.
//   5. lib/paper-job writes them, source 'paper' ('leaflet' is the shop's own «ΦΥΛΛΑΔΙΟ» list).
//
// Every day although the PDF stays the same: the shop may put an item up or change its prices.
// Runs after the catalogue.
//
// dotenv first (ESM hoist trap): the ingest modules import prisma.
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import { cutPhoto } from './lib/ab-leaflet-photos.mjs';
import { fetchBrochures } from './lib/galaxias-api.mjs';
import { linesOf, readPage, troublesOf } from './lib/galaxias-leaflet.mjs';
import { coverDays, leafletsOf, nameOf, OWN_CODE, shopName, toItems, toShelve } from './lib/galaxias-paper.mjs';
import { picturesOf } from './lib/galaxias-photos.mjs';
import { addPhotos, endPaper, placeItems, sayLeft, shopItems, writePaper } from './lib/paper-job.mjs';
import { athensDay } from './lib/paper-leaflet.mjs';
import { indexShop } from './lib/paper-online.mjs';
import { openPdf } from './lib/pdf-page.mjs';
import { fetchWithBackoff } from './lib/polite-http.mjs';
import { makeR2Backend } from './lib/r2-storage.mjs';

const DRY_RUN = process.env.DRY_RUN === '1';
const CHAIN = 'galaxias';

/** The whole leaflet: { …, days, pdf, pages, offers, left }. Throws when it was not really read. */
async function readLeaflet(listed) {
  const res = await fetchWithBackoff(listed.url, {}, { label: `leaflet ${listed.id}`, timeoutMs: 120_000 });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const pdf = await openPdf(Buffer.from(await res.arrayBuffer()));
  const pages = Array.from({ length: pdf.pageCount }, (_, i) => pdf.readPage(i + 1));
  const read = pages.map(readPage);
  const offers = read.flatMap((r) => r.offers); const left = read.flatMap((r) => r.left);
  const days = pages.length ? coverDays(linesOf(pages[0].runs).map((l) => l.text), listed) : null;
  console.log(`   ${listed.id} «${listed.title}» ${days ? `${days.from} to ${days.to}` : `(list: ${listed.from} to ${listed.to})`}: ${pages.length} pages, ${offers.length + left.length} prices, ${offers.length} with their name`);
  const troubles = troublesOf({ pages, offers, left, days });
  if (troubles.length) throw new Error(troubles.join('; '));
  return { ...listed, ...days, pdf, pages, offers, left, prices: read.map((r) => [...r.offers, ...r.left]) };
}

/** One page's photos: each product picture is an object of its own in the PDF. */
const cutter = (leaflets) => async (id, n, some) => {
  const { pdf, pages, prices } = leaflets.find((l) => l.id === id);
  const page = pages[n - 1];
  const pictures = picturesOf(page, prices[n - 1], pdf.pictureFiles(n));
  const cut = new Map();
  for (const i of some) {
    const which = pictures.get(i.printed.offer);
    if (which) cut.set(i, await cutPhoto(pdf, page, which));
  }
  return cut;
};

/** What to ask about these items and the rest of their pages to find the shelves. */
function askShelves(items, leaflets) {
  const ask = (leaflet, o) => toShelve({ name: nameOf(o).name ?? o.printed.join(' '), page: `${leaflet} ${o.page}`, maker: o.maker, kilo: Boolean(o.proof.kilo) });
  const mine = new Set(items.map((i) => i.printed.offer));
  const pages = new Set(items.map((i) => `${i.printed.leaflet} ${i.printed.page}`));
  return {
    asked: items.map((i) => ask(i.printed.leaflet, i.printed.offer)),
    mates: leaflets.flatMap((l) => l.offers.filter((o) => pages.has(`${l.id} ${o.page}`) && !mine.has(o)).map((o) => ask(l.id, o))),
  };
}

async function run() {
  console.log(`📰 Γαλαξίας' printed leaflets${DRY_RUN ? ' (DRY_RUN)' : ''}`);
  const today = athensDay();
  const listed = leafletsOf(await fetchBrochures(), today);
  if (!listed.length) { console.log('   no leaflet holds today'); process.exit(0); } // the last one's offers ended on their own dates
  const leaflets = [];
  const failed = [];
  for (const l of listed) {
    try {
      const read = await readLeaflet(l);
      if (read.from > today) console.log(`      begins on ${read.from}`); else leaflets.push(read);
    } catch (e) {
      failed.push(`Leaflet «${l.title}» (${l.id}) was not used: ${e.message}`);
      console.log(`   ❌ ${failed.at(-1)}`);
    }
  }
  if (!leaflets.length) { console.log('   no offers to add today'); process.exit(failed.length ? 1 : 0); }

  const { default: prisma } = await import('../lib/prisma.ts');
  const shop = indexShop((await shopItems(prisma, CHAIN, OWN_CODE)).map((i) => ({ ...i, name: shopName(i.name) })));
  const items = []; const left = [];
  for (const l of leaflets) {
    const r = toItems(l.offers, l, { shop });
    console.log(`   ${l.id}: the shop has ${r.onWeb} of them itself and asks the printed price for ${r.same} of ${r.compared}; ${r.items.length} only on paper${r.overtaken ? `, not used: ${r.overtaken}` : ''}`);
    left.push(...r.left, ...l.left);
    if (!r.overtaken) items.push(...r.items.filter((i) => !items.some((other) => other.chainItemcode === i.chainItemcode)));
  }
  console.log(`   ${left.length} left out:`);
  sayLeft(left);
  if (!items.length) {
    if (!failed.length) await endPaper(prisma, CHAIN, DRY_RUN);
    process.exit(failed.length ? 1 : 0);
  }
  const { asked, mates } = askShelves(items, leaflets);
  await placeItems(prisma, CHAIN, items, asked, mates);
  await addPhotos(prisma, CHAIN, items, { storage: makeR2Backend(), dryRun: DRY_RUN, cut: cutter(leaflets) });
  for (const l of leaflets) l.pdf.close();
  const report = await writePaper({ chain: CHAIN, items, failed, left, dryRun: DRY_RUN });
  process.exit(report.healthOk ? 0 : 1);
}

run().catch((e) => { console.error(`❌ ${e.stack || e.message}`); process.exit(1); });
