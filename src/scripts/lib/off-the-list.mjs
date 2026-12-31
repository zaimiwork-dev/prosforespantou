// Offers whose item has left the store's lists, though the store never ended them.
//
// When its e-shop has none left, a store takes the item off every list, and the offer
// with it: the offer was over for us, and the app went back to the regular price. In the
// shops, on the leaflet and on the item's own page it still runs. Read by hand on
// 2026-12-31: of 30 My Market pages 22 showed a lower price than the app, at Σκλαβενίτης
// 17 of 22, and 45 of 51 Market In pages still had the offer.
//
// So an importer asks the item's own page before it ends such an offer: what it costs now,
// and whether any are left. The offer goes on as an item of the run, with that price; checked
// now, so its date moves. The app says «Εξαντλημένο online» under its name (lib/sticker). A
// page without the offer, or none at all, ends it.
//
// The last day a store printed is no reason to keep an offer it does not show any more:
// Γαλαξίας took 143 items off its shop on 2026-12-15, whole brands, offers «έως 31/12», and
// its printed leaflet had hardly any of them.
//
// Only after a whole reading: from a partial one nobody can say what has left the list.
//
// No prisma import: the caller passes its client.
import { ONLINE_ONLY, withoutSoldOut, withSoldOut } from '../../lib/sticker.ts';

/**
 * This feed's offers that `listed` (every item code the store lists now, on offer or not)
 * does not have. Also those ended lately whose item no catalogue run has seen since, so a page
 * that did not open last night is asked again; an offer without the store's own dates is
 * given up 14 days after the store last had it (its valid_until).
 */
export async function offTheList(prisma, { chain, source, listed, now = new Date() }) {
  const rows = await prisma.$queryRaw`
    SELECT d.id::text AS id, d.chain_itemcode AS code, d.product_name AS name, d.discounted_price::float AS price,
      d.original_price::float AS "originalPrice", d.description, d.offer_type AS "offerType", d.subcategory AS category,
      d.image_url AS "imageUrl", d.valid_from AS "validFrom", d.valid_until AS "validUntil", d.dates_from_source AS dated,
      d.is_active AS live
    FROM discounts d
    WHERE d.supermarket = ${chain} AND d.source = ${source} AND d.chain_itemcode IS NOT NULL AND d.valid_until > ${now}
      AND (d.is_active OR (d.product_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM price_snapshots s WHERE s.product_id = d.product_id AND s.supermarket = d.supermarket
          AND s.kind = 'normal' AND coalesce(s.last_seen_at, s.recorded_at) > d.updated_at)
        AND NOT EXISTS (SELECT 1 FROM discounts o WHERE o.product_id = d.product_id AND o.supermarket = d.supermarket AND o.is_active)))
    ORDER BY d.is_active DESC, d.updated_at DESC`;
  const has = listed instanceof Set ? listed : new Set(listed);
  return rows.filter((r) => !has.has(r.code));
}

/** The offer as we have it, for the run's items; what its page says goes over it. */
const asItem = (row) => ({
  name: row.name,
  price: row.price,
  originalPrice: row.originalPrice,
  chainItemcode: row.code,
  barcode: null,
  category: row.category,
  imageUrl: row.imageUrl,
  description: withoutSoldOut(row.description),
  offerType: row.offerType,
  validFrom: row.dated ? row.validFrom.toISOString() : undefined,
  validUntil: row.dated ? row.validUntil.toISOString() : undefined,
});

/**
 * Asks each item's own page.
 *   addressOf  code → the page's address, or null
 *   getPage    address → its HTML; null when there is no such page any more
 *   read       (html, row) → { code, soldOut, item } ; item = what the page says of the offer
 *              (price, originalPrice, description, …), null when it is on offer no more;
 *              null = no page of an item
 * @returns {Promise<{ items: object[], warnings: string[] }>}
 */
export async function askTheirPages(rows, { addressOf, getPage, read, wait = async () => {}, maxPages = 600, log = console.log }) {
  const items = [];
  const n = { asked: 0, over: 0, unknown: 0, failed: 0, soldOut: 0 };
  let inARow = 0;
  for (const row of rows) {
    if (n.asked >= maxPages) break;
    const address = addressOf(row.code);
    if (!address) { n.unknown++; continue; }
    if (n.asked) await wait();
    n.asked++;
    let html;
    try {
      html = await getPage(address);
      inARow = 0;
    } catch (e) {
      n.failed++;
      log(`   the page of «${row.name}» did not open: ${e.message}`);
      if (++inARow === 3) break; // the store does not want to be asked now
      continue;
    }
    const page = html && read(html, row);
    // Another item stands at this address now, or the offer is over. What only the e-shop
    // sold («Μόνο online») is over with the last piece.
    if (!page?.item || page.code !== row.code || (page.soldOut && page.item.description?.startsWith(ONLINE_ONLY))) { n.over++; continue; }
    const item = { ...asItem(row), ...page.item };
    if (page.soldOut) n.soldOut++;
    items.push({ ...item, description: page.soldOut ? withSoldOut(item.description) : item.description });
  }
  const left = rows.length - n.asked - n.unknown;
  log(`   ${rows.length} offers left the list: ${n.asked} pages asked, ${items.length} still on offer (${n.soldOut} sold out online), ${n.over} over, ${n.unknown} without a known page${n.failed ? `, ${n.failed} did not open` : ''}${left ? `, ${left} not asked` : ''}`);
  const warnings = n.failed || left ? [`${n.failed + left} offers left the store's list and their pages could not be asked: ended, and asked again next time.`] : [];
  return { items, warnings };
}
