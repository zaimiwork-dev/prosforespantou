// What an item costs at the OTHER chains — exactly the rows its comparison
// sheet shows (an offer there, or that chain's regular shelf price), loaded
// for many items in one batch.
//
// The rows come from comparisonRivals (lib/comparison-count), the lockstep
// twin of actions/get-price-comparison: same pack guard, AI verdicts, name
// guard, 8-row cap, links and fresh-feed shelf prices. This file only does
// the batch loading, mirroring src/scripts/recompute-comparison-counts.mjs.
//
// Explicit .ts extensions: node-run scripts import this file (fire-product-watches).
//
// Two entry points over one core (loadRivals):
//   loadListPrices(offer ids) — the shopping list (lib/list-basket) through
//     actions/get-list-prices (website) and /api/v1/list-prices (app);
//   loadItemPrices(store items) — any item, on offer or not, with its OWN
//     store's offer/shelf price too: the «Ειδοποίησέ με» check
//     (src/scripts/fire-product-watches.mjs) and the watch screens.
import { comparisonRivals, type ComparisonCandidate, type RivalRow } from './comparison-count.ts';
import { itemKey, loadVerdictLookup, pairKeyOf } from './comparison-verdict.ts';
import { linkedItems, loadLinksFor, type ItemRef } from './item-links.ts';
import { loadFreshShelfChains, type FreshChains } from './feed-freshness.ts';
import { onlyItemCodes, ownItemSnapshots, pickShelfRows, seenLatelyWhere, withItemCodes, type ShelfSnapshotInput } from './shelf-comparison.ts';
import { withPublicDealVisibility } from './public-deal-filters.ts';
import type { ItemPrices } from './list-basket.ts';
import type { PricePoint } from './watch-alerts.ts';

// A loyalty-points offer (AB Plus «Με 6€-67 πόντοι») keeps the REGULAR price:
// it is no offer for a price list, an alert or «σε προσφορά» (persona round 5:
// ΦΑΓΕ Total 1kg «σε προσφορά» at 5,35 € over a history «Συνήθως 5,35 €»).
// The store's regular shelf price covers it. NULL offer types are kept —
// a plain «not 'points'» would drop them in SQL.
const NOT_POINTS = { OR: [{ offerType: null }, { offerType: { not: 'points' } }] };

// Structural, like the other loaders in lib (no Prisma import here).
type FindMany = { findMany(args: any): Promise<any[]> };
export type ListPricesReader = {
  // Optional so existing fakes keep working; the size check then skips the
  // product-name fallback for code-less snapshots.
  product?: FindMany;
  discount: FindMany;
  priceSnapshot: FindMany;
  chainProductMapping: FindMany;
  ingestRun: FindMany;
  comparisonVerdict: FindMany;
};

type Offer = ComparisonCandidate & { id: string; productId: string | null };

// One item whose comparison rows we want.
type RivalSource = {
  key: string;
  // The offer the rows are computed for (excluded from its own rivals), if any.
  offerId: string | null;
  productId: string | null;
  productName: string;
  supermarket: string;
  chainItemcode: string | null;
  discountedPrice: number | null;
  barcode: string | null;
};

type Snap = ShelfSnapshotInput & { productId: string; chainItemcode?: string | null };

// A store's item filed on a product record, with the store's own name for it.
type ItemOnRecord = { productId: string; supermarket: string; chainItemcode: string; itemName: string | null };
const ITEM_ON_RECORD = { productId: true, supermarket: true, chainItemcode: true, itemName: true };

async function loadRivals(prisma: ListPricesReader, sources: RivalSource[], now: Date) {
  const links = await loadLinksFor(prisma, sources.map((s) => ({ chain: s.supermarket, code: s.chainItemcode })));
  const linkedOf = new Map(sources.map((s) => [
    s.key,
    linkedItems(links, { chain: s.supermarket, code: s.chainItemcode }).filter((l) => l.chain !== s.supermarket),
  ]));
  const linkedRefs = [...new Map([...linkedOf.values()].flat().map((r) => [itemKey(r), r])).values()];
  const pids = [...new Set(sources.map((s) => s.productId).filter((p): p is string => !!p))];

  // Live, publicly visible offers on the items' products and linked items.
  const candidates: Offer[] = pids.length + linkedRefs.length === 0 ? [] : await prisma.discount.findMany({
    where: withPublicDealVisibility({
      AND: [NOT_POINTS],
      isActive: true,
      validUntil: { gt: now },
      OR: [
        ...(pids.length > 0 ? [{ productId: { in: pids } }] : []),
        ...linkedRefs.map((r) => ({ supermarket: r.chain, chainItemcode: r.code })),
      ],
    }),
    select: { id: true, productId: true, productName: true, supermarket: true, chainItemcode: true, discountedPrice: true },
  });
  const byPid = new Map<string, Offer[]>();
  const byItem = new Map<string, Offer[]>();
  for (const c of candidates) {
    if (c.productId) byPid.set(c.productId, [...(byPid.get(c.productId) ?? []), c]);
    if (c.chainItemcode && c.supermarket) {
      const k = itemKey({ chain: c.supermarket, code: c.chainItemcode });
      byItem.set(k, [...(byItem.get(k) ?? []), c]);
    }
  }
  const clusterOf = (s: RivalSource) => (s.productId ? byPid.get(s.productId) ?? [] : []).filter((o) => o.id !== s.offerId);
  const linkedOffersOf = (s: RivalSource) =>
    (linkedOf.get(s.key) ?? []).flatMap((l) => byItem.get(itemKey(l)) ?? []).filter((o) => o.id !== s.offerId);

  // Regular shelf prices: the barcode clusters, each linked item's product AT
  // ITS OWN CHAIN (via the chain's mapping), and the sources' own products.
  const mappings: ItemOnRecord[] = linkedRefs.length === 0 ? [] :
    await prisma.chainProductMapping.findMany({
      where: { OR: linkedRefs.map((r) => ({ supermarket: r.chain, chainItemcode: r.code })) },
      select: ITEM_ON_RECORD,
    });
  const productOfItem = new Map(mappings.map((m) => [itemKey({ chain: m.supermarket, code: m.chainItemcode }), m.productId]));
  const snapPids = [...new Set([...pids, ...productOfItem.values()])];
  const [freshChains, rawSnaps, offerVerdictOf] = await Promise.all([
    loadFreshShelfChains(prisma, now),
    snapPids.length === 0 ? Promise.resolve([]) : prisma.priceSnapshot.findMany({
      where: { productId: { in: snapPids }, kind: 'normal', AND: [seenLatelyWhere(now)] },
      select: { productId: true, supermarket: true, price: true, recordedAt: true, lastSeenAt: true, chainItemcode: true },
    }),
    loadVerdictLookup(prisma, sources.flatMap((s) => {
      const side = { chain: s.supermarket, code: s.chainItemcode, name: s.productName };
      return [...clusterOf(s), ...linkedOffersOf(s)].map((o) =>
        pairKeyOf(side, { chain: o.supermarket, code: o.chainItemcode, name: o.productName }));
    })),
  ]);
  // A reading without an item code is the store's one item on that record
  // (withItemCodes, lockstep with get-price-comparison): it then passes the
  // same name, size and verdict checks as the rest.
  const uncoded = [...new Set((rawSnaps as Snap[]).filter((sn) => !sn.chainItemcode).map((sn) => sn.productId))];
  const itemsOnRecords: ItemOnRecord[] = uncoded.length === 0 ? [] :
    await prisma.chainProductMapping.findMany({ where: { productId: { in: uncoded } }, select: ITEM_ON_RECORD });
  const snaps = withItemCodes(rawSnaps as Snap[], onlyItemCodes(itemsOnRecords));
  const snapsOf = new Map<string, Snap[]>();
  for (const sn of snaps) snapsOf.set(sn.productId, [...(snapsOf.get(sn.productId) ?? []), sn]);

  // The store's own name for each snapshot's item: a regular price whose item
  // states another net size is not a comparison (comparisonRivals snapshotName).
  const nameOfItem = new Map([...mappings, ...itemsOnRecords].map((m) => [itemKey({ chain: m.supermarket, code: m.chainItemcode }), m.itemName]));
  const snapItems = [...new Map(snaps
    .filter((sn) => sn.supermarket && sn.chainItemcode && !nameOfItem.has(itemKey({ chain: sn.supermarket, code: sn.chainItemcode })))
    .map((sn) => [itemKey({ chain: sn.supermarket as string, code: sn.chainItemcode as string }), { supermarket: sn.supermarket as string, chainItemcode: sn.chainItemcode as string }]))
    .values()];
  const snapNames: { supermarket: string; chainItemcode: string; itemName: string | null }[] = snapItems.length === 0 ? [] :
    await prisma.chainProductMapping.findMany({ where: { OR: snapItems }, select: { supermarket: true, chainItemcode: true, itemName: true } });
  for (const m of snapNames) nameOfItem.set(itemKey({ chain: m.supermarket, code: m.chainItemcode }), m.itemName);
  // Still without a code (several items of the store on one record): their
  // product's own name is the best statement of their size (a My Market 500g
  // snapshot sat on the product a 1kg item had been filed under).
  const codeless = [...new Set(snaps.filter((sn) => !sn.chainItemcode).map((sn) => sn.productId))];
  const productNames: { id: string; name: string }[] = codeless.length === 0 || !prisma.product ? [] :
    await prisma.product.findMany({ where: { id: { in: codeless } }, select: { id: true, name: true } });
  const nameOfProduct = new Map(productNames.map((p) => [p.id, p.name]));
  const snapshotName = (sn: { supermarket: string | null; chainItemcode?: string | null; productId?: string }) =>
    sn.supermarket && sn.chainItemcode
      ? nameOfItem.get(itemKey({ chain: sn.supermarket, code: sn.chainItemcode })) ?? null
      : (sn.productId ? nameOfProduct.get(sn.productId) ?? null : null);
  const linkedSnapsOf = (l: ItemRef) => {
    const pid = productOfItem.get(itemKey(l));
    // The linked item's own price only (lockstep with get-price-comparison):
    // a mixed product record's other items are not the linked item.
    return pid ? ownItemSnapshots((snapsOf.get(pid) ?? []).filter((sn) => sn.supermarket === l.chain), l.code) : [];
  };

  // Verdicts on the shelf rows' pairs too — the product's own snapshots AND the
  // linked items' ones: comparisonRivals hides a shelf row the pair was judged
  // «different» on, but this loader only asked for offer pairs, so My Market's
  // Cannelloni (filed on a linked product record) stayed on the Τορτελίνια
  // item page (12-06).
  const shelfVerdictOf = await loadVerdictLookup(prisma, sources.flatMap((s) => {
    const side = { chain: s.supermarket, code: s.chainItemcode, name: s.productName };
    const own = s.productId ? snapsOf.get(s.productId) ?? [] : [];
    const linked = (linkedOf.get(s.key) ?? []).flatMap(linkedSnapsOf);
    return [...own, ...linked]
      .filter((sn) => sn.supermarket && sn.chainItemcode && sn.supermarket !== s.supermarket)
      .map((sn) => pairKeyOf(side, { chain: sn.supermarket as string, code: sn.chainItemcode as string, name: null }));
  }));
  const verdictOf = (k: string) => offerVerdictOf(k) ?? shelfVerdictOf(k);

  const rivals = new Map<string, RivalRow[]>();
  for (const s of sources) {
    rivals.set(s.key, comparisonRivals({
      source: s,
      clusterOffers: clusterOf(s),
      // The sheet asks "barcode-backed" of the source product (lockstep).
      barcodeBacked: Boolean(s.barcode),
      snapshots: s.productId ? snapsOf.get(s.productId) ?? [] : [],
      freshChains,
      verdictOf,
      linkedOffers: linkedOffersOf(s),
      linkedSnapshots: (linkedOf.get(s.key) ?? []).flatMap(linkedSnapsOf),
      snapshotName,
      now,
    }));
  }
  return { rivals, freshChains, snapsOf };
}

const toChainPrices = (rows: RivalRow[]) => rows
  .filter((r) => r.price != null && Number.isFinite(r.price))
  .map((r) => ({ chain: r.supermarket, price: r.price as number, kind: r.rowType, offerId: r.offerId ?? null, name: r.name ?? null, ...(r.code ? { code: r.code } : {}) }));

export async function loadListPrices(
  prisma: ListPricesReader,
  ids: string[],
  now: Date = new Date(),
): Promise<Record<string, ItemPrices>> {
  if (ids.length === 0) return {};
  const offers: (Offer & { isActive: boolean; validUntil: Date; product: { barcode: string | null } | null })[] =
    await prisma.discount.findMany({
      where: { id: { in: ids } },
      select: {
        id: true, productId: true, productName: true, supermarket: true, chainItemcode: true,
        discountedPrice: true, isActive: true, validUntil: true, product: { select: { barcode: true } },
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
  })), now);

  const out: Record<string, ItemPrices> = {};
  for (const o of offers) {
    out[o.id] = {
      chain: o.supermarket,
      price: Number(o.discountedPrice),
      live: o.isActive && new Date(o.validUntil).getTime() > now.getTime(),
      elsewhere: toChainPrices(rivals.get(o.id) ?? []),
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
      AND: [NOT_POINTS],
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
  const { rivals, freshChains, snapsOf } = await loadRivals(prisma, sources, now);

  const out: Record<string, ItemPricesNow> = {};
  for (const s of sources) {
    const own: PricePoint[] = ownOffers
      .filter((o) => o.supermarket === s.supermarket && o.chainItemcode === s.chainItemcode)
      .map((o) => ({ chain: o.supermarket, price: Number(o.discountedPrice), kind: 'offer' as const, offerId: o.id }));
    // The item's own regular price: its own SKU's snapshots at its own store,
    // under the same freshness gate as every shelf row (lib/feed-freshness).
    const ownSnaps = (snapsOf.get(s.productId as string) ?? [])
      .filter((sn) => sn.supermarket === s.supermarket && (!sn.chainItemcode || sn.chainItemcode === s.chainItemcode));
    const shelf = pickShelfRows({ snapshots: ownSnaps, excludedChains: [], freshChains: freshChains as FreshChains, now })[0];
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
