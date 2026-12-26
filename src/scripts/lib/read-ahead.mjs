// What the one-by-one path of ingest-offers asks the database about its items, asked
// for a part of the list at once. One item at a time it was two to five questions, 0.1 s
// each from GitHub: 280 changed offers of My Market took 2 min 39 s (2026-12-25).
//
// The answers are the database's, plus what this run itself writes meanwhile (the
// `saved…` functions): two items of one product, or a SKU listed twice, must see each
// other. Parts of 100, so that an approval in the admin or another job is seconds behind,
// not a whole run.
//
// No prisma import: the caller passes its client.
import { productIdsByBarcode } from '../../lib/barcode-products.ts';
import { fetchLatestRows, latestRowFor, normItemcode } from './snapshot-seen.mjs';

export const PART = 100;
const unique = (list) => [...new Set(list.filter((v) => v != null && v !== ''))];

/** barcodeOf: item → the barcode that may tie it to a product, or null. */
export async function readAhead(prisma, items, { chain, source, barcodeOf }, retry) {
  const codes = unique(items.map((it) => normItemcode(it.chainItemcode)));
  const names = unique(items.map((it) => it.name));
  const [mappingRows, cacheRows, queueRows, byBarcode] = await Promise.all([
    retry('part: mappings', () => prisma.chainProductMapping.findMany({
      where: { supermarket: chain, chainItemcode: { in: codes } }, select: { id: true, chainItemcode: true, productId: true, matchedVia: true } })),
    retry('part: cache', () => prisma.matchCache.findMany({
      where: { supermarket: chain, rawName: { in: names } }, select: { id: true, rawName: true, productId: true } })),
    retry('part: review list', () => prisma.pendingMatch.findMany({
      where: { supermarket: chain, rawName: { in: names } }, select: { rawName: true, rawPrice: true, brand: true, imageUrl: true } })),
    retry('part: barcodes', () => productIdsByBarcode(prisma, items.map(barcodeOf))),
  ]);
  const mappings = new Map(mappingRows.map((r) => [r.chainItemcode, r]));
  const cache = new Map(cacheRows.map((r) => [r.rawName, r]));
  const queue = new Map(queueRows.map((r) => [r.rawName, r]));

  // Every product an item of this part may turn out to be.
  const productIds = unique([...mappingRows.map((r) => r.productId), ...cacheRows.map((r) => r.productId), ...byBarcode.values()]);
  const [offerRows, snapshotRows] = await Promise.all([
    retry('part: offers', () => prisma.discount.findMany({
      where: { supermarket: chain, source, OR: [{ chainItemcode: { in: codes } }, { productId: { in: productIds } }] },
      select: { id: true, chainItemcode: true, productId: true, discountedPrice: true, isActive: true, updatedAt: true, createdAt: true, clickCount: true } })),
    fetchLatestRows(prisma, chain, productIds, retry, 'part: snapshots'),
  ]);
  const offers = new Map(offerRows.map((r) => [r.id, r]));
  let snapshots = snapshotRows;

  return {
    productIds,
    mappingOf: (item) => mappings.get(normItemcode(item.chainItemcode)) ?? null,
    savedMapping: (row) => { mappings.set(row.chainItemcode, row); },
    productOf: (barcode) => byBarcode.get(barcode) ?? null,
    cached: (item) => cache.get(item.name) ?? null,
    queued: (item) => queue.get(item.name) ?? null,
    savedQueued: (row) => { queue.set(row.rawName, row); },

    offerOf: (chainItemcode) => [...offers.values()].find((o) => o.chainItemcode === chainItemcode) ?? null,
    // A product may have an ended offer of an older SKU too: the one on sale speaks for it,
    // then the one seen last, then by code (the bulk write gives many rows one moment).
    offerOfProduct: (productId) => [...offers.values()].filter((o) => o.productId === productId)
      .sort((a, b) => Number(b.isActive) - Number(a.isActive) || b.updatedAt - a.updatedAt
        || (a.chainItemcode ?? '\uffff').localeCompare(b.chainItemcode ?? '\uffff', 'en'))[0] ?? null,
    onSaleAsAnotherSku: (productId, chainItemcode) => [...offers.values()]
      .some((o) => o.productId === productId && o.isActive && o.chainItemcode != null && o.chainItemcode !== chainItemcode),
    savedOffer: (row) => { offers.set(row.id, row); },

    /** The newest snapshot of this SKU, else the product's newest one from before snapshots had a SKU. */
    lastSnapshot: (productId, chainItemcode) => latestRowFor(snapshots, productId, chainItemcode),
    savedSnapshot: (row) => {
      const same = (s) => s.productId === row.productId && normItemcode(s.chainItemcode) === normItemcode(row.chainItemcode);
      snapshots = [...snapshots.filter((s) => !same(s)), row];
    },
  };
}
