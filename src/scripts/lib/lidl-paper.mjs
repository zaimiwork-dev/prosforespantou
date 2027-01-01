// What only Lidl's printed leaflet has (2026-12-24), beside the offers of its site
// (adapters/lidl.mjs): some 40 to 90 prices a day, most of them food of known makers.
//
//   1. The weekly leaflets that hold now (lib/lidl-flyers) are read as text, page by
//      page (lib/lidl-leaflet). One whose own numbers do not hold together is not used.
//   2. lib/lidl-leaflet-items leaves out everything the site has. A leaflet that does
//      not agree with the site is not used either.
//   3. finishPaper gives each item a shelf (lib/dm-shelves), a photo
//      (lib/lidl-leaflet-photos) and, without a number of Lidl's, a product record.
import crypto from 'node:crypto';
import sharp from 'sharp';
import { browsePlace } from '../../lib/browse-tree.ts';
import { categorizeForChain } from '../../lib/categories.ts';
import { placeByAisles } from '../../lib/shelf-aisles.ts';
import { NO_SHELF, shelfId, shelvesOf } from './dm-shelves.mjs';
import { makerOf } from './dm-site.mjs';
import { ingestCatalog } from './ingest-catalog.mjs';
import { withDbRetry } from './ingest-offers.mjs';
import { productId, productPhoto, productTitle } from './lidl-eshop.mjs';
import { download, flyersNow } from './lidl-flyers.mjs';
import { AMOUNT, OWN_CODE, isPackOnly, nameOf, toItems } from './lidl-leaflet-items.mjs';
import { bestPrint, cutSharp, picturesOf, productPictures } from './lidl-leaflet-photos.mjs';
import { readPage, troublesOf } from './lidl-leaflet.mjs';
import { nameWithPack, packOf } from './lidl-pack.mjs';
import { allPrices, anyPrice, offerNow, shelfPriceNow, shopPeriods } from './lidl-reading.mjs';
import { isMirroredUrl } from './mirror-images.mjs';
import { openPdf } from './pdf-page.mjs';
import { makeR2Backend } from './r2-storage.mjs';
import { similarShelves, standOn } from './shelves-elsewhere.mjs';
import { storePhoto } from './store-photo.mjs';

const CHAIN = 'lidl';

// ── What the leaflets have and the site has not ──────────────────────────────

async function readLeaflet({ pdf: url, ...flyer }) {
  const pdf = await openPdf(await download(url));
  const sheets = Array.from({ length: pdf.pageCount }, (_, i) => pdf.readPage(i + 1));
  const pages = sheets.map((p) => readPage(p, pdf.drawPage(p.no, Math.round(p.width * 3))));
  return { ...flyer, pdf, sheets, pages, troubles: troublesOf(sheets, pages) };
}

// A product of the site as lib/lidl-leaflet-items wants it.
function siteItem(p, now) {
  const periods = shopPeriods(p, now);
  return {
    code: String(productId(p)),
    name: nameWithPack(productTitle(p), packOf(anyPrice(p, now))),
    maker: p.brand?.name ?? null,
    photo: productPhoto(p),
    prices: allPrices(p),
    price: shelfPriceNow(p, now),
    days: periods.find((d) => (!d.from || d.from <= now) && (!d.until || now <= d.until)) ?? periods[0] ?? null,
    ordinary: !periods.length && !offerNow(p, now),
  };
}

/** Every item of Lidl's the app knows: its last regular price, its photo and that of its last offer. */
const knownItems = (prisma) => withDbRetry('Lidl items', () => prisma.$queryRaw`
  SELECT m.chain_itemcode AS code, coalesce(m.item_name, p.name) AS name, p.image_url AS photo,
    s.price::float8 AS price, d.image_url AS "offerPhoto"
  FROM chain_product_mappings m JOIN products p ON p.id = m.product_id
  LEFT JOIN LATERAL (
    SELECT price FROM price_snapshots
    WHERE product_id = m.product_id AND supermarket = ${CHAIN} AND kind = 'normal' AND (chain_itemcode = m.chain_itemcode OR chain_itemcode IS NULL)
    ORDER BY recorded_at DESC LIMIT 1) s ON true
  LEFT JOIN LATERAL (
    SELECT image_url FROM discounts
    WHERE supermarket = ${CHAIN} AND source = 'leaflet' AND chain_itemcode = m.chain_itemcode
    ORDER BY updated_at DESC LIMIT 1) d ON true
  WHERE m.supermarket = ${CHAIN}`);

/**
 * products: every one of the site. → { items, leaflets, known, warnings, partial }:
 * items for ingestOffers, each with `printed` (where it stands on paper) beside it.
 * partial: a leaflet that holds now was not used.
 */
export async function paperOffers(prisma, { products, now }) {
  const leaflets = [];
  for (const flyer of await flyersNow(now)) leaflets.push(await readLeaflet(flyer));
  if (!leaflets.length) console.log('   no weekly leaflet holds today');
  const known = await knownItems(prisma);
  const { items, left, later, over, onSite, agreed } = toItems(leaflets.filter((l) => !l.troubles.length), {
    site: products.map((p) => siteItem(p, now)), known: known.filter((k) => /^\d+$/.test(k.code)), now,
  });

  const refused = [];
  for (const l of leaflets) {
    const a = agreed.find((x) => x.name === l.name);
    const why = l.troubles.join('; ') || a.why;
    console.log(`   leaflet «${l.name}»: ${l.sheets.length} pages, ${l.pages.flatMap((p) => p.offers).length} offers${a ? `, ${a.found} of them on the site (${a.off} with other days)` : ''}`);
    if (why) refused.push(`Leaflet «${l.name}» was not used: ${why}.`);
    for (const x of l.pages.flatMap((p) => p.left)) console.log(`   not read: p. ${x.page}, ${x.price ?? x.seen}: ${x.why}`);
  }
  console.log(`   only on paper: ${items.length} offers today; ${onSite} are on the site, ${later} start later, ${over} are over, ${left.length} left out`);
  for (const l of left) console.log(`   left out: ${l.leaflet} p. ${l.page}, «${l.name}» ${l.price} €: ${l.why}`);
  return { items, leaflets, known, partial: refused.length > 0, warnings: refused };
}

// ── Shelf, photo, product ───────────────────────────────────────────────────

// Lidl's aisles are on its site only: for these the other stores and the rest of the
// page say where they stand, as for Discount Markt.
async function placeItems(prisma, own, leaflets) {
  const sheetOf = ({ leaflet, page }) => `${leaflet}/${page}`;
  // Of 152 offers with «Κάθε συσκ.» and no amount none was food; a lettuce has «Το τεμ.».
  const ask = (name, page, size) => ({ name, also: null, page, brand: makerOf(name), loose: /κιλό/iu.test(size ?? ''), baked: false, noAmount: isPackOnly(size) });
  const sheets = new Set(own.map((i) => sheetOf(i.printed)));
  const mine = new Set(own.map((i) => i.printed.offer));
  const mates = leaflets.flatMap((l) => l.pages.map((p) => ({ key: `${l.name}/${p.no}`, offers: p.offers })))
    .filter((p) => sheets.has(p.key)).flatMap((p) => p.offers.filter((o) => !mine.has(o)).map((o) => ask(nameOf(o.name), p.key, o.size)));
  const shelves = shelvesOf([...own.map((i) => ask(i.name, sheetOf(i.printed), i.printed.offer.size)), ...mates], { own: [], similar: await similarShelves(prisma, CHAIN) });
  own.forEach((item, i) => {
    // Without an amount it is a tool, a book, a bouquet. Those stand on a shelf only
    // when the name alone says the same one.
    const sure = AMOUNT.test(item.printed.offer.size ?? '') || shelves[i] === shelfId(browsePlace(item.name, categorizeForChain(CHAIN, item.name).dept) ?? {});
    standOn(CHAIN, item, sure ? shelves[i] : NO_SHELF);
  });
}

/**
 * The product's own photo (then `imageUrl` stays null), the one of its last offer, or
 * the picture in the leaflet. Only of what is sold by weight or volume: beside a tool
 * or a pair of boots the leaflet has several pictures, or a person wearing them.
 */
async function addPhotos(items, { leaflets, known, dryRun }) {
  const have = new Map(known.map((k) => [k.code, k]));
  const count = { kept: 0, cut: 0, uploaded: 0, none: 0, failed: 0 };
  const products = new Map(leaflets.map((l) => [l, null]));
  // Where the item is printed, with the pictures that are its own there.
  const shownAt = (print) => {
    const l = leaflets.find((x) => x.name === print.leaflet);
    if (!products.get(l)) products.set(l, productPictures(l.pdf, l.sheets));
    const { offers } = l.pages[print.page - 1];
    const pictures = products.get(l)[print.page - 1];
    return { l, page: print.page, pictures, which: picturesOf(pictures, offers, l.sheets[print.page - 1])[offers.indexOf(print.offer)] };
  };

  const open = new Map(); // leaflet and page → [{ item, which }]
  for (const item of items) {
    const { photo, offerPhoto } = have.get(item.chainItemcode) ?? {};
    if (item.imageUrl || photo || isMirroredUrl(offerPhoto)) {
      if (!item.imageUrl && !photo) item.imageUrl = offerPhoto;
      count.kept++;
      continue;
    }
    const best = AMOUNT.test(item.printed.offer.size ?? '') ? bestPrint(item.printed.prints.map(shownAt)) : null;
    if (!best) { count.none++; continue; }
    const key = `${best.l.name}/${best.page}`;
    if (!open.has(key)) open.set(key, { ...best, list: [] });
    open.get(key).list.push({ item, which: best.which });
  }

  const storage = dryRun ? null : makeR2Backend();
  for (const { l, page, list } of open.values()) {
    const sheet = await sharpPage(l, page);
    for (const { item, which } of list) {
      try {
        const jpg = await cutSharp(l.pdf, l.sheets[page - 1], which, sheet);
        count.cut++;
        if (!storage) continue;
        // The name carries the photo's own print: another picture gets another name.
        const key = `${CHAIN}/leaflet-${item.chainItemcode.replace(OWN_CODE, '')}-${crypto.createHash('sha1').update(jpg).digest('hex').slice(0, 10)}.jpg`;
        await storePhoto(storage, key, jpg, 'image/jpeg');
        count.uploaded++;
        item.imageUrl = storage.publicUrlFor(key);
      } catch (e) {
        if (++count.failed <= 3) console.log(`   photo of «${item.name}» failed: ${e.message}`);
      }
    }
  }
  console.log(`   photos: ${count.kept} we had, ${count.cut} out of the leaflet (${count.uploaded} new), ${count.none} without, ${count.failed} failed`);
}

// The page as Lidl shows it on its site, twice as sharp as the pictures in the PDF.
// Null without it: then the PDF's own do.
async function sharpPage(l, no) {
  try {
    if (l.pictures.length !== l.sheets.length) return null; // picture n may be another page
    const { data, info } = await sharp(await download(l.pictures[no - 1])).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch (e) {
    console.log(`   page ${no} of «${l.name}» as a picture: ${e.message}`);
    return null;
  }
}

/** Shelf, photo and product record of what paperOffers found; the items change in place. */
export async function finishPaper(prisma, { items, leaflets, known }, { dryRun }) {
  const own = items.filter((i) => i.printed.own);
  if (own.length) await placeItems(prisma, own, leaflets);
  await addPhotos(items, { leaflets, known, dryRun });
  for (const l of leaflets) l.pdf.close();
  if (dryRun) {
    for (const i of items) console.log(`   p. ${i.printed.page} | ${i.name} | ${i.price.toFixed(2)}${i.originalPrice ? ` από ${i.originalPrice.toFixed(2)}` : ''} | ${i.description ?? '-'} | ${i.printed.own ? `${i.aisle ?? '-'} | ${i.category}` : i.chainItemcode} | έως ${i.validUntil.slice(0, 10)}`);
  }
  if (!own.length) return;
  await ingestCatalog({
    chain: CHAIN,
    sourceLabel: 'leaflet-items',
    dryRun,
    items: own.map(({ chainItemcode, name, price, imageUrl, aisle, category, printed }) => ({
      chainItemcode, name, price, imageUrl, aisle,
      unitInfo: printed.size, unitStated: Boolean(printed.size),
      baseline: false, // an offer's price is no shelf price
      place: placeByAisles(name, categorizeForChain(CHAIN, name, category).dept, aisle ? [{ store: CHAIN, aisle }] : [], new Map()),
    })),
  });
}
