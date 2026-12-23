// Discount Markt → offers, every day, by an ordinary program (2026-12-24; the
// owner wants the app not to depend on AI). The store sells nothing online: its
// offers are a paper leaflet, and its website shows about half of them.
//
//   node src/scripts/dm-leaflet.mjs      DRY_RUN=1: prints them, writes nothing;
//     with it also NOW=<iso> (the offers of another day), OUT=<dir> (the photos)
//     and FORCE_BACKUP=1 (as if the program could not read the leaflet)
//
//   1. discountmarkt.gr lists its leaflets with their days. Those of today are
//      read (lib/dm-leaflet-page): PDFs with real text.
//   2. Its offer pages add the maker and a clean photo, the pages of its own
//      brands more photos and the aisles they stand in (lib/dm-site).
//   3. lib/dm-leaflet-items makes the offers of today, lib/dm-shelves says on
//      which shelf each one stands, addPhotos looks for the best photo there is.
//   4. ingestCatalog gives every item a product of its own (this store prints no
//      item codes), ingestOffers writes the offers, source 'leaflet'.
//
// A leaflet that is only pictures (every one until 2026-12-22), or whose numbers
// do not hold together, goes to the backup: the job lets Claude read its pages
// once (scripts/dm-leaflet-backup.mjs), the reading is kept, and this program runs
// again with it. Without a reading the website's offers stand in and nothing is
// ended.
//
// The files are read again every day on purpose: offers start and end within the
// leaflet's days, and «ελέγχθηκε» must be true.
//
// dotenv first (ESM hoist trap): the ingest modules import prisma.
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { categorizeForChain } from '../lib/categories.ts';
import { PER_KILO_NOTE } from '../lib/offer-unit.ts';
import { sizeConflict } from '../lib/pack-info.ts';
import { placeByAisles, shelfAisle } from '../lib/shelf-aisles.ts';
import { departmentOf } from '../lib/shelf-department.ts';
import { cropPhoto, drawnPage, readingKey } from './lib/dm-leaflet-backup.mjs';
import { cardHolds, holdsNow, pagesOf, toItems } from './lib/dm-leaflet-items.mjs';
import { readPage, troublesOf } from './lib/dm-leaflet-page.mjs';
import { photoRank, photosOf } from './lib/dm-leaflet-photos.mjs';
import { pagesOfReading } from './lib/dm-leaflet-reading.mjs';
import { NO_SHELF, shelfId, shelvesOf } from './lib/dm-shelves.mjs';
import { SITE, cardsOf, leafletsOf, linksOf, makerOf, makersOf, ownProducts, pdfOf } from './lib/dm-site.mjs';
import { saysMaker } from './lib/dm-words.mjs';
import { ingestCatalog } from './lib/ingest-catalog.mjs';
import { ingestOffers, printReport, withDbRetry } from './lib/ingest-offers.mjs';
import { mirrorImages } from './lib/mirror-images.mjs';
import { openPdf } from './lib/pdf-page.mjs';
import { fetchWithBackoff, pace } from './lib/polite-http.mjs';
import { makeR2Backend } from './lib/r2-storage.mjs';
import { similarDepartments } from './lib/similar-department.mjs';

const CHAIN = 'discountmarkt';
const DRY_RUN = process.env.DRY_RUN === '1';
const OUT = DRY_RUN ? process.env.OUT : null;
const now = DRY_RUN && process.env.NOW ? new Date(process.env.NOW) : new Date();
const FORCE_BACKUP = DRY_RUN && process.env.FORCE_BACKUP === '1';
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  'Accept-Language': 'el-GR,el;q=0.9',
};

async function download(url) {
  const res = await fetchWithBackoff(url, { headers: HEADERS }, { label: url, timeoutMs: 90_000 });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}
const html = async (url) => (await download(url)).toString('utf8');

// ---- the store's website ---------------------------------------------------

const MOST_PAGES = 50;
// Every offer page and brand page the site itself links to, from its home page
// on. Old offer pages are still online: a page nobody links to is not read.
async function readSite() {
  const found = { offer: new Map(), brand: new Map() };
  const pages = [`${SITE}/`];
  const failed = [];
  for (const url of pages) {
    try {
      const text = await html(url);
      for (const part of Object.keys(found)) {
        if (url.startsWith(`${SITE}/${part}/`)) for (const card of cardsOf(text)) found[part].set(card.id, card);
        for (const link of linksOf(text, part)) if (!pages.includes(link) && pages.length < MOST_PAGES) pages.push(link);
      }
    } catch (e) {
      failed.push(`A page of the website was not read: ${e.message}`);
    }
    await pace(300);
  }
  const site = { cards: [...found.offer.values()], own: [...found.brand.values()], failed };
  console.log(`   website: ${pages.length} pages, ${site.cards.length} offers (${site.cards.filter((c) => cardHolds(c, now)).length} of today), ${site.own.length} products of its own brands`);
  for (const f of failed) console.log(`   ⚠️ ${f}`);
  return site;
}

// One leaflet with everything printed in it. `read` is null when neither the
// program nor an earlier reading can say what is in it.
async function readLeaflet(prisma, { id, title }) {
  const url = pdfOf(await html(`${SITE}/wp-admin/admin-ajax.php?action=fb3d_send_post&id=${id}`));
  if (!url || new URL(url).origin !== SITE) throw new Error(`no PDF behind the leaflet «${title}»`);
  const file = await download(url);
  const pdf = await openPdf(file);
  const pages = Array.from({ length: pdf.pageCount }, (_, i) => pdf.readPage(i + 1));
  const read = pages.map(readPage);
  const troubles = FORCE_BACKUP ? ['a rehearsal of the backup'] : troublesOf(pages, read);
  console.log(`   leaflet «${title}»: ${pages.length} pages, ${read.flatMap((r) => r.offers).length} offers`);
  if (!troubles.length) return { title, url, pdf, pages, read };
  const key = readingKey(file);
  const kept = await withDbRetry('kept reading', () => prisma.scraperState.findUnique({ where: { key } }));
  console.log(`   ⚠️ the program cannot read it: ${troubles.join('; ')}${kept ? ' (read by Claude)' : ''}`);
  return { title, url, pdf, pages, troubles, read: kept && pagesOfReading(JSON.parse(kept.value), pages.length) };
}

// ---- what we have ------------------------------------------------------------

/** Every item of this store the app knows, with its product and its last offer. alone: no other store sells it. */
const knownItems = (prisma) => withDbRetry('known items', () => prisma.$queryRaw`
  SELECT m.chain_itemcode AS code, coalesce(m.item_name, p.name) AS name,
    p.id::text AS "productId", p.name AS product, p.brand, p.image_url AS photo, p.unit_info AS "unitInfo",
    p.supermarket = ${CHAIN} AND NOT EXISTS (
      SELECT 1 FROM chain_product_mappings x WHERE x.product_id = p.id AND x.id <> m.id) AS alone,
    o.price, o.until, o.seen, o.photo AS "offerPhoto"
  FROM chain_product_mappings m JOIN products p ON p.id = m.product_id
  LEFT JOIN LATERAL (
    SELECT d.discounted_price::float8 AS price, d.valid_until AS until, d.updated_at AS seen, d.image_url AS photo FROM discounts d
    WHERE d.supermarket = ${CHAIN} AND d.source = 'leaflet' AND d.chain_itemcode = m.chain_itemcode
    ORDER BY d.updated_at DESC LIMIT 1) o ON true
  WHERE m.supermarket = ${CHAIN}`);

const NOT_FOOD = ['Προσωπική Φροντίδα', 'Βρεφικά Είδη', 'Είδη Καθαρισμού & Σπιτιού', 'Είδη Κατοικιδίων'];
/** Gives each item its `aisle` (our own words for a shelf) and its `category`. */
async function placeItems(prisma, items, own) {
  const shop = await withDbRetry('where the other stores keep things', () => prisma.$queryRaw`
    SELECT DISTINCT coalesce(m.item_name, p.name) AS name, p.browse_cat AS cat, p.browse_sub AS sub
    FROM chain_product_mappings m JOIN products p ON p.id = m.product_id
    WHERE m.aisle IS NOT NULL AND m.supermarket <> ${CHAIN} AND p.merged_into IS NULL`);
  const similar = similarDepartments(shop.map((s) => ({ name: s.name, department: shelfId(s) })));
  const shelves = shelvesOf(items.map(({ name, description, printed }) => ({
    name, also: printed.site?.name ?? null, page: printed.page, brand: printed.brand ?? makerOf(name),
    loose: printed.per === 'kilo', baked: /φούρνο/.test(description ?? ''),
  })), { own, similar });
  items.forEach((item, i) => {
    const label = categorizeForChain(CHAIN, item.name).dept;
    const [cat, sub] = shelves[i] && shelves[i] !== NO_SHELF ? shelves[i].split('/') : [];
    item.aisle = shelves[i] && shelfAisle(cat ? { cat, sub } : null);
    // «Φρυγανιέρα» is a toaster: without a shelf its name alone puts it on no food list.
    item.category = cat ? departmentOf(cat, sub, label) : item.aisle && !NOT_FOOD.includes(label) ? item.aisle : label;
  });
}

// ---- photos ------------------------------------------------------------------

/**
 * The best photo of each item: the one on the store's website, another
 * supermarket's of the same product and maker, a whole one out of the leaflet,
 * and one with a corner missing only while there is nothing better. `imageUrl`
 * stays null where the product already shows the best.
 */
async function addPhotos(items, { known, own, leaflets }) {
  const count = { website: 0, kept: 0, whole: 0, part: 0, none: 0, uploaded: 0, failed: 0 };
  const have = new Map(known.map((k) => [k.code, k]));
  const ownPhoto = ownProducts(own);
  for (const item of items) item.imageUrl = (item.printed.site ?? ownPhoto(item.name, item.printed.brand))?.photo ?? null;
  const storage = DRY_RUN ? null : makeR2Backend();
  if (storage) await mirrorImages({ chain: CHAIN, items, match: (url) => url.startsWith(SITE), headers: HEADERS, paceMs: 200 });

  const open = new Map(); // leaflet/page → its items without a good photo
  for (const item of items) {
    if (item.imageUrl && (DRY_RUN || !item.imageUrl.startsWith(SITE))) { count.website++; continue; }
    item.imageUrl = null; // a copy that failed
    const { photo, product, brand, unitInfo, offerPhoto } = have.get(item.chainItemcode) ?? {};
    const its = (url) => photoRank(url) !== 3 || (saysMaker(`${brand ?? ''} ${product}`, item.printed.brand ?? makerOf(item.name)) && !sizeConflict(item.name, { name: product, unitInfo }).conflict);
    const best = [photo, offerPhoto].filter((url) => url && its(url)).sort((a, b) => photoRank(b) - photoRank(a))[0] ?? null;
    if (best && best !== photo) item.imageUrl = best;
    if (photoRank(best) >= 2) { count.kept++; continue; }
    const key = `${item.printed.leaflet}/${item.printed.page}`;
    open.set(key, [...(open.get(key) ?? []), { item, best }]);
  }

  for (const [key, list] of open) {
    const [l, no] = key.split('/').map(Number);
    const { pdf, pages, read, troubles } = leaflets[l] ?? {};
    const offers = read?.[no - 1]?.offers ?? [];
    const photos = !pdf ? [] : troubles ? await boxed(pdf, no, offers) : photosOf(pdf, pages[no - 1], offers);
    for (const { item, best } of list) {
      const photo = photos[offers.indexOf(item.printed.offer)];
      if (!photo || photoRank(best) >= (photo.whole ? 2 : 1)) { count[best ? 'kept' : 'none']++; continue; }
      try {
        const jpg = await photo.cut();
        const kind = photo.whole ? 'leaflet' : 'part';
        count[photo.whole ? 'whole' : 'part']++;
        if (OUT) fs.writeFileSync(path.join(OUT, `${kind}-p${no}-${item.chainItemcode}.jpg`), jpg);
        if (!storage) continue;
        // The name carries the photo's own print: another picture gets another name.
        const file = `${CHAIN}/${kind}-${item.chainItemcode}-${crypto.createHash('sha1').update(jpg).digest('hex').slice(0, 10)}.jpg`;
        await storage.upload(file, jpg, 'image/jpeg');
        count.uploaded++;
        item.imageUrl = storage.publicUrlFor(file);
      } catch (e) {
        if (++count.failed <= 3) console.log(`   photo of «${item.name}» failed: ${e.message}`);
      }
    }
  }
  console.log(`   photos: ${count.website} from the website, ${count.kept} we had, ${count.whole} whole ones and ${count.part} with something missing out of the leaflet (${count.uploaded} new), ${count.none} without, ${count.failed} failed`);
}

// A page that was read by Claude has a box around each photo, and no more.
async function boxed(pdf, no, offers) {
  const page = await drawnPage(pdf, no, 1600, 92);
  return offers.map((o) => o.photo && { whole: false, cut: () => cropPhoto(page, o.photo) });
}

// ---- saving --------------------------------------------------------------------

// The store's products. A leaflet price is an offer's, never a shelf price. What
// no other store sells takes the leaflet's full name, its maker and the better photo.
async function saveProducts(prisma, items, known) {
  await ingestCatalog({
    chain: CHAIN,
    sourceLabel: 'leaflet-items',
    dryRun: DRY_RUN,
    items: items.map(({ chainItemcode, name, price, imageUrl, aisle, category, printed }) => ({
      chainItemcode, name, price, imageUrl, aisle, brand: printed.brand, baseline: false,
      place: placeByAisles(name, categorizeForChain(CHAIN, name, category).dept, aisle ? [{ store: CHAIN, aisle }] : [], new Map()),
      ...(printed.per === 'kilo' ? { unitInfo: PER_KILO_NOTE, unitStated: true } : {}),
    })),
  });
  const have = new Map(known.filter((k) => k.alone).map((k) => [k.code, k]));
  const better = items.flatMap((item) => {
    const k = have.get(item.chainItemcode);
    if (!k) return [];
    const photo = photoRank(item.imageUrl) > photoRank(k.photo) ? item.imageUrl : k.photo;
    const brand = item.printed.brand ?? k.brand;
    return k.product === item.name && k.photo === photo && k.brand === brand ? [] : [{ id: k.productId, name: item.name, brand, photo }];
  });
  console.log(`   products with a better name or photo: ${better.length}`);
  if (DRY_RUN || !better.length) return;
  await withDbRetry('better names', () => prisma.$executeRaw`
    UPDATE products p SET name = v.name, brand = v.brand, image_url = v.photo
    FROM unnest(${better.map((b) => b.id)}::uuid[], ${better.map((b) => b.name)}::text[], ${better.map((b) => b.brand)}::text[], ${better.map((b) => b.photo)}::text[]) AS v(id, name, brand, photo)
    WHERE p.id = v.id`);
}

async function run() {
  console.log(`🗞️ Discount Markt, the offers of ${now.toLocaleString('el-GR', { timeZone: 'Europe/Athens' })}${DRY_RUN ? ' (DRY_RUN)' : ''}`);
  const listed = leafletsOf(await html(`${SITE}/offer-brochures/`));
  if (!listed.length) throw new Error('no leaflet is listed on the website');
  console.log(`   leaflets: ${listed.map((l) => `«${l.title}»`).join(', ')}`);
  const site = await readSite();
  const today = site.cards.filter((c) => cardHolds(c, now));
  const { default: prisma } = await import('../lib/prisma.ts');
  const known = await knownItems(prisma);

  const leaflets = [];
  // One that does not say its days is read too: every page has its own.
  for (const l of listed.filter((x) => !x.from || !x.until || holdsNow(x, now))) leaflets.push(await readLeaflet(prisma, l));
  const unread = leaflets.filter((l) => !l.read);
  const warnings = [...site.failed];
  if (unread.length && process.env.GITHUB_OUTPUT && process.env.BACKUP !== 'done' && !process.env.CAPTURE_DIR) {
    // The next steps of the job read it and start this program again.
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `read=${unread[0].url}\n`);
    console.log('   nothing written yet: Claude reads the pages first');
    process.exit(0);
  }
  let partial = unread.length > 0;
  for (const l of leaflets) {
    if (l.troubles) warnings.push(`Leaflet «${l.title}»: ${l.troubles.join('; ')}. ${l.read ? 'Claude read its pages.' : 'The offers of the website stand in for it.'}`);
  }
  const found = toItems([...leaflets.map((l) => l.read ?? []), ...(unread.length ? [pagesOf(today)] : [])], { now, known, makers: makersOf(site.own, known.filter((k) => k.alone).map((k) => k.brand)), cards: site.cards });
  const { items, left, later, over, starts, alone } = found;
  console.log(`   ${items.length} offers today: ${items.filter((i) => i.printed.known).length} known, ${items.filter((i) => i.printed.site).length} also on the website; ${later} start later${starts ? ` (first ${new Date(starts).toLocaleDateString('el-GR', { timeZone: 'Europe/Athens' })})` : ''}, ${over} are over, ${left.length} left out`);
  for (const l of left) console.log(`   left out: p. ${l.page}, «${l.name}» ${l.price} €: ${l.why}`);
  for (const c of alone) console.log(`   only on the website: «${c.name}» ${c.price} €`);
  if (!items.length) {
    // Between two leaflets: the old offers have ended on their own dates.
    console.log('   nothing holds today');
    process.exit(partial ? 1 : 0);
  }
  // The store fills both from one list: many offers of the website that the
  // leaflet does not have mean that the leaflet was not read well.
  if (alone.length > today.length * 0.2) {
    partial = true;
    warnings.push(`${alone.length} of the ${today.length} offers of the website were not found in the leaflet.`);
  }
  if (left.length) warnings.push(`${left.length} printed price(s) were left out, see the log.`);

  await placeItems(prisma, items, site.own);
  if (!process.env.CAPTURE_DIR) {
    await addPhotos(items, { known, own: site.own, leaflets });
    await saveProducts(prisma, items, known);
  }
  for (const l of leaflets) l.pdf.close();
  if (DRY_RUN) {
    for (const i of items) console.log(`   p. ${i.printed.page} | ${i.name} | ${i.price.toFixed(2)}${i.originalPrice ? ` από ${i.originalPrice.toFixed(2)}` : ''} | ${i.description ?? '-'} | ${i.aisle ?? '-'} | ${i.category} | έως ${i.validUntil.slice(0, 10)} | ${i.printed.site ? 'site' : '-'}`);
  }
  const report = await ingestOffers({
    chain: CHAIN,
    source: 'leaflet',
    items: items.map(({ aisle: _, printed: __, ...item }) => item),
    dryRun: DRY_RUN,
    // Every page was read, so the list is complete: what is not in it has ended.
    siteTotal: items.length,
    partial,
    extraWarnings: warnings,
  });
  printReport(report);
  process.exit(report.healthOk ? 0 : 1);
}

run().catch((e) => { console.error(`❌ ${e.stack || e.message}`); process.exit(1); });
