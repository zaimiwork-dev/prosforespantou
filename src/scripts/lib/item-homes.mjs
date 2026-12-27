// A store's item that an old name guess put under another product gets its own
// (the rule and the why: lib/item-home). The store's catalogue run calls this:
// it lets such an item go and makes the product from the store's own data, as it
// does for any item it sees for the first time. Here is the reading before that
// and the move after it. The caller passes its client.

import { itemsLeaving } from '../../lib/item-home.ts';
import { linkedItems, loadLinksFor } from '../../lib/item-links.ts';
import { printedBarcode, usableBarcodes } from '../../lib/link-truth.ts';
import { isUniversalGtin } from '../../lib/gtin.ts';

// More than this share of a run at once: the names were not read well, not the
// links. The first night 12-24: 4 % of My Market, 5,5 % of Σκλαβενίτης.
export const MAX_LEAVING = 0.1;

const keyOf = (chain, code) => `${chain}#${code}`;
const addTo = (map, key, value) => map.set(key, (map.get(key) ?? new Set()).add(value));

/**
 * The items of this run that leave their product.
 * items: the run's own ({ chainItemcode, name, barcode }); mappings: the store's
 * ({ chainItemcode, productId, matchedVia, itemName }).
 */
export async function findLeaving(prisma, chain, items, mappings, retry = (_label, fn) => fn()) {
  const nameNow = new Map(items.map((it) => [String(it.chainItemcode), it.name]));
  // Until 2026-12-06 a scale code tied two stores like a barcode, though each store
  // hands those numbers out itself (lib/gtin): Γαλαξίας' vegan cheese stood on My
  // Market's potatoes. With another store on the product such a tie is a guess too.
  const byOwnNumber = new Set(items.filter((it) => it.barcode && !isUniversalGtin(it.barcode)).map((it) => String(it.chainItemcode)));
  const ownTies = mappings.filter((m) => m.matchedVia === 'barcode' && byOwnNumber.has(String(m.chainItemcode)));
  const withOthers = new Set(ownTies.length === 0 ? [] : (await retry('item homes: other stores', () => prisma.$queryRawUnsafe(
    `SELECT DISTINCT product_id::text AS id FROM chain_product_mappings WHERE supermarket <> $1 AND product_id = ANY ($2::uuid[])`,
    chain, [...new Set(ownTies.map((m) => m.productId))]))).map((r) => r.id));
  const guesses = [
    ...mappings.filter((m) => m.matchedVia === 'cache' && nameNow.has(String(m.chainItemcode))),
    ...ownTies.filter((m) => withOthers.has(m.productId)),
  ].map((m) => ({ code: String(m.chainItemcode), name: nameNow.get(String(m.chainItemcode)), productId: m.productId }));
  if (guesses.length === 0) return [];

  const productIds = [...new Set(guesses.map((g) => g.productId))];
  const guessed = new Set(productIds);
  const neighbours = new Map();
  for (const m of mappings) {
    if (!guessed.has(m.productId)) continue;
    const code = String(m.chainItemcode);
    neighbours.set(m.productId, [...(neighbours.get(m.productId) ?? []), { code, name: nameNow.get(code) ?? m.itemName ?? null, via: m.matchedVia }]);
  }

  const [products, itemBarcodes] = await Promise.all([
    retry('item homes: products', () => prisma.$queryRawUnsafe(
      `SELECT p.id::text, p.name, p.unit_info AS "unitInfo",
          array_remove(array_agg(b.barcode) || p.barcode, NULL) AS barcodes
        FROM products p LEFT JOIN product_barcodes b ON b.product_id = p.id
        WHERE p.id = ANY ($1::uuid[]) GROUP BY p.id`, productIds)),
    retry('item homes: barcodes', () => prisma.$queryRawUnsafe(
      `SELECT chain, chain_itemcode AS code, barcode FROM item_barcodes
        WHERE chain = $1 AND chain_itemcode = ANY ($2::text[]) AND source <> 'inferred'`, chain, guesses.map((g) => g.code))),
  ]);
  const records = new Map(products.map((p) => [p.id, { name: p.name, unitInfo: p.unitInfo }]));
  const naming = new Map();
  for (const p of products) for (const b of p.barcodes) if (isUniversalGtin(b)) addTo(naming, p.id, printedBarcode(b));
  const names = (productId, barcodes) => [...(barcodes ?? [])].some((b) => naming.get(productId)?.has(b));

  const own = usableBarcodes([
    ...itemBarcodes.map((r) => ({ item: keyOf(r.chain, r.code), barcode: r.barcode })),
    ...items.filter((it) => it.barcode).map((it) => ({ item: keyOf(chain, it.chainItemcode), barcode: String(it.barcode) })),
  ]);
  const byBarcode = (item) => (names(item.productId, own.get(keyOf(chain, item.code))) ? 'barcode' : null);
  const first = itemsLeaving({ guesses, records, neighbours, tie: byBarcode });
  if (first.length === 0) return [];

  // Only what would leave needs its links read: one to another store's item that
  // belongs on this product keeps it there.
  const links = await retry('item homes: links', () => loadLinksFor(prisma, first.map((l) => ({ chain, code: l.code }))));
  const linked = [...new Map(first.flatMap((l) => linkedItems(links, { chain, code: l.code })).map((r) => [keyOf(r.chain, r.code), r])).values()];
  const at = [linked.map((r) => r.chain), linked.map((r) => r.code)];
  const [homes, theirs] = linked.length === 0 ? [[], []] : await Promise.all([
    retry('item homes: linked items', () => prisma.$queryRawUnsafe(
      `SELECT m.supermarket AS chain, m.chain_itemcode AS code, m.product_id::text AS "productId" FROM chain_product_mappings m
        JOIN unnest($1::text[], $2::text[]) AS v(chain, code) ON m.supermarket = v.chain AND m.chain_itemcode = v.code
        WHERE m.matched_via IN ('catalog', 'barcode')`, ...at)),
    retry('item homes: linked barcodes', () => prisma.$queryRawUnsafe(
      `SELECT b.chain, b.chain_itemcode AS code, b.barcode FROM item_barcodes b
        JOIN unnest($1::text[], $2::text[]) AS v(chain, code) ON b.chain = v.chain AND b.chain_itemcode = v.code
        WHERE b.source <> 'inferred'`, ...at)),
  ]);
  const homeOf = new Map(homes.map((h) => [keyOf(h.chain, h.code), h.productId]));
  const theirOwn = usableBarcodes(theirs.map((r) => ({ item: keyOf(r.chain, r.code), barcode: r.barcode })));
  const tie = (item) => byBarcode(item)
    ?? (linkedItems(links, { chain, code: item.code }).some((r) => {
      const key = keyOf(r.chain, r.code);
      return homeOf.get(key) === item.productId || names(item.productId, theirOwn.get(key));
    }) ? 'link' : null);
  return itemsLeaving({ guesses: first.map(({ code, name, productId }) => ({ code, name, productId })), records, neighbours, tie });
}

/**
 * What belongs to an item follows it to its new product: price history, offers,
 * the phones that watch it, the store's saved names for it. moves: [{ code, name,
 * from, to }]. Raw SQL: «ελέγχθηκε» (updated_at) stays the importer's.
 *
 * A transaction may last 5 seconds: 50 items of My Market took 5,1 on 2026-12-27
 * and all stayed behind. A step that is too slow is done again as two halves.
 */
export async function moveItems(prisma, chain, moves, retry = (_label, fn) => fn()) {
  if (moves.length === 0) return { readings: 0, offers: 0 };
  try {
    return await moveTogether(prisma, chain, moves, retry);
  } catch (e) {
    if (moves.length === 1 || !/expired transaction|P2028/.test(`${e.code ?? ''} ${e.message}`)) throw e;
    const half = Math.ceil(moves.length / 2);
    const a = await moveItems(prisma, chain, moves.slice(0, half), retry);
    const b = await moveItems(prisma, chain, moves.slice(half), retry);
    return { readings: a.readings + b.readings, offers: a.offers + b.offers };
  }
}

async function moveTogether(prisma, chain, moves, retry) {
  const args = [chain, moves.map((m) => m.code), moves.map((m) => m.from), moves.map((m) => m.to)];
  const V = 'unnest($2::text[], $3::uuid[], $4::uuid[]) AS v(code, from_id, to_id)';
  const [readings, offers] = await retry('item homes: move', () => prisma.$transaction([
    prisma.$executeRawUnsafe(`UPDATE price_snapshots s SET product_id = v.to_id
      FROM ${V} WHERE s.product_id = v.from_id AND s.supermarket = $1 AND s.chain_itemcode = v.code`, ...args),
    // An offer held without a product because its pack did not fit has one now.
    prisma.$executeRawUnsafe(`UPDATE discounts d SET product_id = v.to_id
      FROM ${V} WHERE d.supermarket = $1 AND d.chain_itemcode = v.code AND (d.product_id = v.from_id OR d.product_id IS NULL)`, ...args),
    prisma.$executeRawUnsafe(`UPDATE product_watches w SET product_id = v.to_id
      FROM ${V} WHERE w.chain = $1 AND w.chain_itemcode = v.code AND w.product_id = v.from_id`, ...args),
    // By name, not by product: another item of the store may stay on the old one.
    prisma.$executeRawUnsafe(`WITH v AS (SELECT * FROM unnest($2::text[], $3::uuid[], $4::uuid[], $5::text[]) AS v(code, from_id, to_id, name)),
        n AS (SELECT from_id, to_id, name FROM v
          UNION SELECT v.from_id, v.to_id, d.product_name FROM v JOIN discounts d ON d.supermarket = $1 AND d.chain_itemcode = v.code)
      UPDATE match_cache c SET product_id = n.to_id
      FROM n WHERE c.supermarket = $1 AND c.product_id = n.from_id AND c.raw_name = n.name`, ...args, moves.map((m) => m.name)),
  ]));
  return { readings, offers };
}
