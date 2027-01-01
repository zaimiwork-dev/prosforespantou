// What an item costs at the OTHER chains — exactly the rows its comparison
// sheet shows (an offer there, or that chain's regular shelf price), loaded
// for many items in one batch.
//
// The rows come from lib/store-comparison, as on the offer's page and in the
// nightly count; this file puts them in the shape a list needs.
//
// Explicit .ts extensions: node-run scripts import this file (fire-product-watches).
//
// Two entry points:
//   loadListPrices(offer ids) — the shopping list (lib/list-basket) through
//     actions/get-list-prices (website) and /api/v1/list-prices (app);
//   loadItemPrices(store items) — any item, on offer or not, with its OWN
//     store's offer/shelf price too: the «Ειδοποίησέ με» check
//     (src/scripts/fire-product-watches.mjs) and the watch screens.
import type { RivalRow } from './comparison-count.ts';
import { itemKey } from './comparison-verdict.ts';
import { ownItemSnapshots, pickShelfRows } from './shelf-comparison.ts';
import { withPublicDealVisibility } from './public-deal-filters.ts';
import { PRICE_FOR_ALL } from './offer-kinds.ts';
import { loadRivals, type ComparisonReader, type LiveOffer, type RivalSource } from './store-comparison.ts';
import type { ItemPrices } from './list-basket.ts';
import type { PricePoint } from './watch-alerts.ts';

// PRICE_FOR_ALL: a loyalty-points offer (AB Plus «Με 6€-67 πόντοι») keeps the
// REGULAR price: it is no offer for a price list, an alert or «σε προσφορά»
// (persona round 5: ΦΑΓΕ Total 1kg «σε προσφορά» at 5,35 € over a history
// «Συνήθως 5,35 €»). The store's regular shelf price covers it. A price for
// members only (Lidl Plus) is not one the shopper can count on.

export type ListPricesReader = ComparisonReader;

const toChainPrices = (rows: RivalRow[]) => rows
  .filter((r) => r.price != null && Number.isFinite(r.price))
  .map((r) => ({ chain: r.supermarket, price: r.price as number, kind: r.rowType, offerId: r.offerId ?? null, name: r.name ?? null, ...(r.code ? { code: r.code } : {}) }));

export async function loadListPrices(
  prisma: ListPricesReader,
  ids: string[],
  now: Date = new Date(),
): Promise<Record<string, ItemPrices>> {
  if (ids.length === 0) return {};
  const offers: (LiveOffer & { isActive: boolean; validUntil: Date; datesFromSource: boolean; product: { barcode: string | null } | null })[] =
    await prisma.discount.findMany({
      where: { id: { in: ids } },
      select: {
        id: true, productId: true, productName: true, supermarket: true, chainItemcode: true,
        discountedPrice: true, isActive: true, validUntil: true, datesFromSource: true, product: { select: { barcode: true } },
      },
    });
  if (offers.length === 0) return {};
  const { rivals } = await loadRivals(prisma, offers.map((o) => ({
    key: o.id,
    offerId: o.id,
    productId: o.productId,
    productName: o.productName,
    supermarket: o.supermarket as string,
    chainItemcode: o.chainItemcode ?? null,
    discountedPrice: o.discountedPrice ?? null,
    barcode: o.product?.barcode ?? null,
  })), { now, paid: PRICE_FOR_ALL });

  const out: Record<string, ItemPrices> = {};
  for (const o of offers) {
    const live = o.isActive && new Date(o.validUntil).getTime() > now.getTime();
    out[o.id] = {
      chain: o.supermarket,
      price: Number(o.discountedPrice),
      live,
      elsewhere: toChainPrices(rivals.get(o.id) ?? []),
      // Our own bookkeeping date is never told as an end (lib/expiry-label).
      ...(live && o.datesFromSource ? { until: new Date(o.validUntil).toISOString() } : {}),
    };
  }
  return out;
}

/**
 * The same for list lines that are no offer: a store's item at its regular price
 * (the app's «shelf:chain:code»). Keyed `${chain}:${code}`. `price` is what its own
 * store asks today, an offer that started since counted in. No price of its own
 * store known today: absent, and the list keeps the price it was added at.
 */
export async function loadShelfListPrices(
  prisma: ListPricesReader,
  items: { chain: string; code: string }[],
  now: Date = new Date(),
): Promise<Record<string, ItemPrices>> {
  const out: Record<string, ItemPrices> = {};
  for (const it of Object.values(await loadItemPrices(prisma, items, now))) {
    const own = it.points.filter((p) => p.chain === it.chain).map((p) => p.price);
    if (own.length === 0) continue;
    out[`${it.chain}:${it.code}`] = {
      chain: it.chain,
      price: Math.min(...own),
      live: true,
      elsewhere: it.points.filter((p) => p.chain !== it.chain).map((p) => ({ chain: p.chain, price: p.price, kind: p.kind, offerId: p.offerId ?? null })),
    };
  }
  return out;
}

export type ItemPricesNow = {
  chain: string;
  code: string;
  name: string;
  productId: string;
  // Every price we can prove for this product right now: the item's own live
  // offers and its store's regular price, then the other stores' rows.
  points: PricePoint[];
};

/**
 * Prices for store items, on offer or not (keyed `${chain}#${code}`). The
 * item's name is the store's own (item_name) when known, else its product's.
 * Unknown items (no mapping) are absent.
 */
export async function loadItemPrices(
  prisma: ListPricesReader,
  items: { chain: string; code: string }[],
  now: Date = new Date(),
): Promise<Record<string, ItemPricesNow>> {
  if (items.length === 0) return {};
  const maps: { supermarket: string; chainItemcode: string; productId: string; itemName: string | null; product: { name: string; barcode: string | null } }[] =
    await prisma.chainProductMapping.findMany({
      where: { OR: items.map((i) => ({ supermarket: i.chain, chainItemcode: i.code })) },
      select: { supermarket: true, chainItemcode: true, productId: true, itemName: true, product: { select: { name: true, barcode: true } } },
    });
  if (maps.length === 0) return {};
  const ownOffers = await prisma.discount.findMany({
    where: withPublicDealVisibility({
      AND: [PRICE_FOR_ALL],
      isActive: true,
      validUntil: { gt: now },
      OR: maps.map((m) => ({ supermarket: m.supermarket, chainItemcode: m.chainItemcode })),
    }),
    select: { id: true, supermarket: true, chainItemcode: true, discountedPrice: true, productName: true },
  }) as { id: string; supermarket: string; chainItemcode: string; discountedPrice: number; productName: string }[];
  // The store's own wording drives the sheet's pack/name guards, so it must
  // be the same words the product page uses: the store's item name, else its
  // live offer's name, else (last resort) the product's.
  const offerName = new Map(ownOffers.map((o) => [itemKey({ chain: o.supermarket, code: o.chainItemcode }), o.productName]));
  const sources: RivalSource[] = maps.map((m) => ({
    key: itemKey({ chain: m.supermarket, code: m.chainItemcode }),
    offerId: null,
    productId: m.productId,
    productName: m.itemName || offerName.get(itemKey({ chain: m.supermarket, code: m.chainItemcode })) || m.product.name,
    supermarket: m.supermarket,
    chainItemcode: m.chainItemcode,
    discountedPrice: null,
    barcode: m.product.barcode,
  }));
  const { rivals, freshChains, snapsOf } = await loadRivals(prisma, sources, { now, paid: PRICE_FOR_ALL, ownPrices: true });

  const out: Record<string, ItemPricesNow> = {};
  for (const s of sources) {
    const own: PricePoint[] = ownOffers
      .filter((o) => o.supermarket === s.supermarket && o.chainItemcode === s.chainItemcode)
      .map((o) => ({ chain: o.supermarket, price: Number(o.discountedPrice), kind: 'offer' as const, offerId: o.id }));
    // The item's own regular price: its own SKU's snapshots at its own store
    // (a reading without a code may be of another size on the same record, as
    // for a linked item), under the same freshness gate as every shelf row.
    const ownSnaps = ownItemSnapshots(
      (snapsOf.get(s.productId as string) ?? []).filter((sn) => sn.supermarket === s.supermarket), s.chainItemcode as string);
    const shelf = pickShelfRows({ snapshots: ownSnaps, excludedChains: [], freshChains, now })[0];
    if (shelf) own.push({ chain: s.supermarket, price: shelf.price, kind: 'shelf' });
    out[s.key] = {
      chain: s.supermarket,
      code: s.chainItemcode as string,
      name: s.productName,
      productId: s.productId as string,
      points: [...own, ...toChainPrices(rivals.get(s.key) ?? [])],
    };
  }
  return out;
}
