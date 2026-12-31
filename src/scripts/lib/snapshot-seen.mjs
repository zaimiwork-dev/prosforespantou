// Pure helpers + one batched writer for per-SKU price snapshots and their
// `lastSeenAt` (SRV-02). No prisma import: the caller passes its client, so the
// pure parts are unit-testable and the dotenv-before-prisma rule is untouched.
//
// A PriceSnapshot is written only when a price CHANGES. `lastSeenAt` is the last
// run that still saw that exact price for that SKU, so "the offer ended" can be
// told apart from "the offer is still running, nothing changed".

import { isPriceForAll } from '../../lib/offer-kinds.ts';
import { splitNote } from '../../lib/sticker.ts';

// ===== An offer's price is not the regular price =====
// Most shops print one price on an item, so on offer days the catalogue reads the
// offer's. On 2026-12-24 some 700 products of ΑΒ, Μασούτης and Market In (and ~900 of
// Bazaar's leaflet) carried their offer's price as the regular one: «κανονικά ~Y €»
// goes silent and the price chart says the shop became cheaper. Two rules:
//  - the catalogue neither writes nor confirms a regular price that is lower than
//    the last one and equal to the item's own live offer (planNormalSnapshots);
//  - on the first morning of an offer the catalogue may come before the offers run:
//    a new offer takes that reading over (isOffersOwnReading).
// Only for offers without a sticker: with «1+1 Δώρο» or «-10% στα 2» the price of one
// piece IS the regular one.

/** Does this offer make its item's price an offer price? */
export const isPlainOffer = ({ offerType, description }) => isPriceForAll(offerType) && !splitNote(description).sticker;

const EARLY_DAYS = 3;
/** An offer our own readings prove (ΑΒ's «Μόνο», lib/ab-shelf) owns its low price for as long as it can be one. */
export const PROVEN_DAYS = 30;
/**
 * `reading`: the item's last snapshot; `before`: the regular price read before it.
 * True when a new offer at `price` was read by the catalogue as a regular price in
 * the last days: lower than the shop asked until then, or the first we ever read.
 */
export function isOffersOwnReading(reading, before, price, now = new Date(), days = EARLY_DAYS) {
  return reading?.kind === 'normal' && reading.price === price
    && now.getTime() - new Date(reading.recordedAt).getTime() < days * 86400000
    && (!before || before.price > price);
}

/**
 * The regular price an item had before `price`, its price now, and until when we read
 * it there: { price, until }, or null when it never had another. `readings`: its
 * regular ones, newest first.
 */
export function regularPriceBefore(readings, price) {
  const i = readings.findIndex((r) => r.price !== price);
  if (i < 0) return null;
  return { price: readings[i].price, until: i > 0 ? readings[i - 1].recordedAt : readings[i].lastSeenAt ?? readings[i].recordedAt };
}

/** Item code → its regular readings, newest first (its own, or the product's from before readings had a code). */
export async function fetchRegularReadings(prisma, supermarket, codes, retry) {
  const byCode = new Map();
  for (const chunk of chunked([...new Set(codes)])) {
    const rows = await retry('regular readings', () => prisma.$queryRawUnsafe(`
      SELECT m.chain_itemcode AS code, s.price::float8 AS price, s.recorded_at AS "recordedAt", s.last_seen_at AS "lastSeenAt"
      FROM chain_product_mappings m
      JOIN price_snapshots s ON s.supermarket = m.supermarket AND s.product_id = m.product_id
        AND (s.chain_itemcode IS NULL OR s.chain_itemcode = m.chain_itemcode)
      WHERE m.supermarket = $1 AND m.chain_itemcode = ANY($2) AND s.kind = 'normal'
      ORDER BY s.recorded_at DESC`, supermarket, chunk));
    for (const r of rows) byCode.set(r.code, [...(byCode.get(r.code) ?? []), r]);
  }
  return byCode;
}

const itemKey = (productId, chainItemcode) => `${productId}|${normItemcode(chainItemcode) ?? ''}`;

/** Item → the prices of its live offers, for planNormalSnapshots. */
export function offerPricesOf(offers) {
  const prices = new Map();
  for (const o of offers.filter(isPlainOffer)) {
    const key = itemKey(o.productId, o.chainItemcode);
    prices.set(key, [...(prices.get(key) ?? []), o.discountedPrice]);
  }
  return prices;
}

export const BUMP_CHUNK = 1000;

export const normItemcode = (v) => (v == null || v === '' ? null : String(v));

// WHERE for "the latest snapshot this item should be compared with".
// With an itemcode: that SKU's own history. Without: today's behaviour exactly
// (the whole product at that chain).
export function snapshotLookupWhere(productId, supermarket, chainItemcode, extra = {}) {
  const code = normItemcode(chainItemcode);
  return code
    ? { productId, supermarket, chainItemcode: code, ...extra }
    : { productId, supermarket, ...extra };
}

// Rows are the latest snapshot per (productId, chainItemcode), any order of
// keys. The row an item is compared with:
//  - an itemcode item: its own row; failing that the product's latest row with
//    no itemcode (history written before this column existed - without this
//    fallback every live SKU would write one duplicate snapshot on first run);
//  - an item without itemcode: the product's latest row of any SKU (old rule).
export function latestRowFor(rows, productId, chainItemcode) {
  const code = normItemcode(chainItemcode);
  const mine = rows.filter((r) => r.productId === productId);
  const newest = (list) => list.reduce((a, b) => (!a || +new Date(b.recordedAt ?? 0) > +new Date(a.recordedAt ?? 0) ? b : a), null);
  if (code) {
    const own = mine.find((r) => (r.chainItemcode ?? null) === code);
    if (own) return own;
    return mine.find((r) => (r.chainItemcode ?? null) === null) ?? null;
  }
  return newest(mine);
}

// seen: [{ productId, chainItemcode|null, price, snapshotId? }] - items this run
// saw WITHOUT moving their price. Returns the snapshot ids whose lastSeenAt may
// be bumped: only a snapshot that still carries the seen price (a newer row at
// another price means the seen price is not what that row recorded).
export function pickSnapshotIdsToBump(seen, latestRows) {
  const ids = new Set();
  for (const s of seen) {
    if (s.snapshotId) { ids.add(s.snapshotId); continue; }
    const row = latestRowFor(latestRows, s.productId, s.chainItemcode);
    if (row && row.price === s.price) ids.add(row.id);
  }
  return [...ids];
}

export function chunked(list, size = BUMP_CHUNK) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

// In SQL, because Prisma's own «distinct» picks in memory: the whole price history of
// the products travelled here every night to keep one row of each. The rows without a
// code are one group. Of two rows of one moment it is always the same one (by id).
const LATEST = `
  SELECT DISTINCT ON (product_id, chain_itemcode) id::text AS id, product_id::text AS "productId",
    chain_itemcode AS "chainItemcode", price, kind, recorded_at AS "recordedAt"
  FROM price_snapshots
  WHERE supermarket = $1 AND product_id = ANY ($2::uuid[]) AND ($3::text IS NULL OR kind = $3)
  ORDER BY product_id, chain_itemcode, recorded_at DESC, id`;

// Latest snapshot per (productId, chainItemcode) at one chain, batched by
// product. `kind` narrows (the catalogue pass asks for 'normal').
export async function fetchLatestRows(prisma, supermarket, productIds, retry, label, { kind = null } = {}) {
  const rows = [];
  for (const chunk of chunked([...new Set(productIds)])) {
    rows.push(...await retry(label, () => prisma.$queryRawUnsafe(LATEST, supermarket, chunk, kind)));
  }
  return rows;
}

// ONE statement per 1,000 ids, never one per item.
export async function bumpLastSeen(prisma, ids, at, retry, label = 'bump lastSeenAt') {
  let n = 0;
  for (const chunk of chunked(ids)) {
    const res = await retry(label, () =>
      prisma.priceSnapshot.updateMany({ where: { id: { in: chunk } }, data: { lastSeenAt: at } }));
    n += res.count;
  }
  return n;
}

// Catalogue pass: wants = [{ productId, chainItemcode|null, price }] against the
// latest 'normal' rows. Changed (or no history) -> a new row carrying the SKU and
// lastSeenAt = recordedAt; unchanged -> reported so the caller can bump it; the price
// of the item's own live offer (offerPrices) -> left alone.
export function planNormalSnapshots(wants, latestRows, supermarket, at = new Date(), offerPrices = new Map()) {
  const toWrite = [];
  const seenUnchanged = [];
  const onOffer = [];
  for (const w of wants) {
    const row = latestRowFor(latestRows, w.productId, w.chainItemcode);
    if ((!row || w.price < row.price) && offerPrices.get(itemKey(w.productId, w.chainItemcode))?.includes(w.price)) { onOffer.push(w); continue; }
    if (row && row.price === w.price) { seenUnchanged.push(w); continue; }
    toWrite.push({
      productId: w.productId,
      supermarket,
      price: w.price,
      isDiscounted: false,
      kind: 'normal',
      chainItemcode: normItemcode(w.chainItemcode),
      recordedAt: at,
      lastSeenAt: at,
    });
  }
  return { toWrite, seenUnchanged, onOffer };
}

// An offer row that a healthy run had deactivated (the chain stopped listing
// it) and that is listed again is a NEW offer period, even at the same price.
// Bumping the old promo snapshot's lastSeenAt instead drew ONE offer from the
// first period to today: Μασούτης Nescafe Classic 200g at 5,64 € on 08-03 and
// again on 11-29 showed as a four-month offer on the price chart (2026-12-02).
export function offerReappeared(existing) {
  return Boolean(existing) && existing.isActive === false;
}
