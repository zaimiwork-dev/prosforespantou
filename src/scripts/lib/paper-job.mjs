// What the daily jobs of the printed leaflets share (masoutis-paper, galaxias-paper): what the
// store's own shop has, a shelf, a photo once, and the writing. How a leaflet is read and which
// of its prices are certain is each store's own.
//
// Import dotenv before this: the ingest modules bring prisma.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { categorizeForChain } from '../../lib/categories.ts';
import { PER_KILO_NOTE } from '../../lib/offer-unit.ts';
import { placeByAisles, shelfAisle } from '../../lib/shelf-aisles.ts';
import { NO_SHELF, shelvesOf } from './dm-shelves.mjs';
import { ingestCatalog } from './ingest-catalog.mjs';
import { ingestOffers, printReport, withDbRetry } from './ingest-offers.mjs';
import { similarShelves, standOn } from './shelves-elsewhere.mjs';
import { storePhoto } from './store-photo.mjs';

/**
 * Everything the store's shop sells, without what only its paper has (codes `ownCode`…):
 * [{ code, name, pid, prices: [asked this month], now: today's price or null }].
 */
export async function shopItems(prisma, chain, ownCode) {
  const items = await withDbRetry('the shop', () => prisma.$queryRaw`
    SELECT m.chain_itemcode AS code, coalesce(m.item_name, p.name) AS name, m.product_id AS pid
    FROM chain_product_mappings m JOIN products p ON p.id = m.product_id
    WHERE m.supermarket = ${chain} AND NOT starts_with(m.chain_itemcode, ${ownCode})`);
  const paid = await withDbRetry('its prices', () => prisma.$queryRaw`
    SELECT product_id AS pid, price::float AS price, false AS offer, last_seen_at AS seen FROM price_snapshots
    WHERE supermarket = ${chain} AND (recorded_at > now() - interval '30 days' OR last_seen_at > now() - interval '21 days')
    UNION SELECT product_id, discounted_price::float, true, updated_at FROM discounts
    WHERE supermarket = ${chain} AND is_active AND source <> 'paper' AND product_id IS NOT NULL
    ORDER BY offer DESC, seen DESC NULLS LAST`);
  const prices = new Map(); // the first is today's: the offer, else the shelf price seen last
  for (const { pid, price } of paid) (prices.get(pid) ?? prices.set(pid, []).get(pid)).push(price);
  const known = items.map((i) => ({ ...i, prices: prices.get(i.pid) ?? [], now: prices.get(i.pid)?.[0] ?? null }));
  // Without the shop everything would look as if only the leaflet had it.
  const priced = known.filter((i) => i.prices.length).length;
  if (known.length < 5000 || priced < 3000) throw new Error(`only ${known.length} items of the shop are known, ${priced} with a price`);
  return known;
}

/**
 * The shelf in the app: where all the stores keep what is called alike, and what else is on that
 * page. asked: what to ask per item (lib/dm-shelves); mates: the same for the rest of their pages.
 */
export async function placeItems(prisma, chain, items, asked, mates) {
  const shelves = shelvesOf([...asked, ...mates], { own: [], similar: await similarShelves(prisma, null) });
  items.forEach((item, k) => {
    standOn(chain, item, shelves[k]);
    // «Εκπαιδευτικό σκυλάκι FISHER PRICE» on a page of toys is nothing for a dog.
    if (shelves[k] === NO_SHELF && item.category === 'Είδη Κατοικιδίων') item.category = shelfAisle(null);
  });
}

/**
 * A photo once for every new offer; without a clean one there is none.
 * cut(leafletId, page, items) → Map(item → JPEG): one page's photos.
 */
export async function addPhotos(prisma, chain, items, { storage, dryRun, cut }) {
  const rows = await withDbRetry('kept photos', () => prisma.discount.findMany({
    where: { supermarket: chain, source: 'paper', chainItemcode: { in: items.map((i) => i.chainItemcode) } }, select: { chainItemcode: true, imageUrl: true },
  }));
  const kept = new Map(rows.map((r) => [r.chainItemcode, r.imageUrl]));
  for (const i of items) i.imageUrl = kept.get(i.chainItemcode) ?? null;
  const fresh = items.filter((i) => !kept.has(i.chainItemcode));
  const count = { cut: 0, none: 0, failed: 0 };
  const pages = new Map();
  for (const i of fresh) { const k = `${i.printed.leaflet} ${i.printed.page}`; pages.set(k, [...(pages.get(k) ?? []), i]); }
  for (const [k, some] of pages) {
    const [id, n] = k.split(' ');
    try {
      const photos = await cut(id, Number(n), some);
      for (const i of some) {
        const jpg = photos.get(i);
        if (!jpg) { count.none++; continue; }
        count.cut++;
        if (dryRun && process.env.PHOTOS_DIR) fs.writeFileSync(path.join(process.env.PHOTOS_DIR, `${i.chainItemcode}.jpg`), jpg);
        if (!storage || dryRun) continue;
        const key = `${chain}/${i.chainItemcode}-${crypto.createHash('sha1').update(jpg).digest('hex').slice(0, 10)}.jpg`;
        await storePhoto(storage, key, jpg, 'image/jpeg');
        i.imageUrl = storage.publicUrlFor(key);
      }
    } catch (e) {
      count.failed += some.length;
      if (count.failed <= 3) console.log(`   photos of page ${n} failed: ${e.message}`);
    }
  }
  console.log(`   photos: ${items.length - fresh.length} looked at before, ${count.cut} cut from the pages${dryRun ? ' (nothing uploaded)' : ''}, ${count.none} without, ${count.failed} failed`);
}

/** The log of what was left out and why. SHOW_LEFT=1 names every one. */
export function sayLeft(left) {
  const why = {};
  for (const l of left) { const k = l.why.replace(/:.*/, ''); why[k] = (why[k] ?? 0) + 1; }
  for (const [k, n] of Object.entries(why).sort((a, b) => b[1] - a[1])) console.log(`      ${n} × ${k}`);
  if (process.env.SHOW_LEFT) for (const l of left) console.log(`   left out: p. ${l.page}, «${l.name ?? ''}» ${l.price} €: ${l.why}`);
}

/** The store's leaflets were all read and none of them counts today: the offers written before are over. */
export async function endPaper(prisma, chain, dryRun) {
  // Raw SQL: «ελέγχθηκε …» stays the day the leaflet was last good.
  const count = dryRun ? await prisma.discount.count({ where: { supermarket: chain, source: 'paper', isActive: true } })
    : await prisma.$executeRaw`UPDATE discounts SET is_active = false WHERE supermarket = ${chain} AND source = 'paper' AND is_active`;
  console.log(`   no offers today; ${count} earlier ones ${dryRun ? 'would be ' : ''}switched off`);
}

/** Products of their own, then the offers with source 'paper'. failed: leaflets that were not read: then no offer ends. */
export async function writePaper({ chain, items, failed, left, dryRun }) {
  if (dryRun) for (const i of items) console.log(`   p. ${i.printed.page} | ${i.name} | ${i.price.toFixed(2)}${i.originalPrice ? ` από ${i.originalPrice.toFixed(2)}` : ''} | ${i.description ?? '-'} | ${i.category} | ${i.aisle ?? '-'} | ${i.validFrom.slice(0, 10)} έως ${i.validUntil.slice(0, 10)}`);
  await ingestCatalog({
    chain,
    sourceLabel: 'paper-items',
    dryRun,
    items: items.map(({ chainItemcode, price, imageUrl, category, aisle, printed }) => ({
      chainItemcode, name: printed.name, price, imageUrl,
      baseline: false, // an offer's price is no shelf price
      aisle,
      place: placeByAisles(printed.name, categorizeForChain(chain, printed.name, category).dept, aisle ? [{ store: chain, aisle }] : [], new Map()),
      ...(printed.kilo ? { unitInfo: PER_KILO_NOTE, unitStated: true } : {}),
    })),
  });
  const report = await ingestOffers({
    chain,
    source: 'paper',
    items: items.map(({ printed: _, aisle: __, ...item }) => item),
    dryRun,
    // Every page was read, so the list is complete: what is not in it has ended.
    siteTotal: items.length,
    partial: failed.length > 0,
    extraWarnings: [...failed, ...(left.length ? [`${left.length} printed price(s) were left out, see the log.`] : [])],
  });
  printReport(report);
  return report;
}
