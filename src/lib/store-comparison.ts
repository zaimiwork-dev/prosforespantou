// What an item costs at the OTHER stores: the one place that decides it.
//
// Three readers, one answer (2026-12-26). Until then the offer's page, the lists
// and the nightly count each gathered the rows their own way and could disagree:
// a card said «Φθηνότερο» or «3 καταστήματα» and the page showed something else.
//   actions/get-price-comparison        the offer's page, website and app
//   lib/list-prices                     shopping list, item pages, alerts
//   scripts/recompute-comparison-counts «N καταστήματα» and «Φθηνότερο» on the cards
// This file gathers the rows; which of them count is comparisonRivals
// (lib/comparison-count). A new check goes there and holds for all three.
//
// Explicit .ts extensions: node-run scripts import this file.
import { comparisonRivals, type ComparisonCandidate, type RivalRow } from './comparison-count.ts';
import { itemKey, loadVerdictLookup, pairKeyOf, type VerdictLookup } from './comparison-verdict.ts';
import { linkedItems, loadLinksFor, type ItemRef, type LinkGraph } from './item-links.ts';
import { loadFreshShelfChains, type FreshChains } from './feed-freshness.ts';
import { onlyItemCodes, ownItemSnapshots, seenLatelyWhere, withItemCodes, type ShelfSnapshotInput } from './shelf-comparison.ts';
import { withPublicDealVisibility } from './public-deal-filters.ts';
import { PAID_AT_THE_TILL } from './offer-kinds.ts';

// Structural, like the other loaders in lib (no Prisma import here).
type FindMany = { findMany(args: any): Promise<any[]> };
export type ComparisonReader = {
  // Optional so existing fakes keep working; the size check then skips the
  // product-name fallback for code-less snapshots.
  product?: FindMany;
  discount: FindMany;
  priceSnapshot: FindMany;
  chainProductMapping: FindMany;
  ingestRun: FindMany;
  comparisonVerdict: FindMany;
};

export type LiveOffer = ComparisonCandidate & { id: string; productId: string | null };

// One item whose comparison rows we want.
export type RivalSource = {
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

export type Snap = ShelfSnapshotInput & { productId: string; chainItemcode?: string | null };

type Options = {
  now?: Date;
  // Which offers of other stores count (lib/offer-kinds).
  paid?: Record<string, unknown>;
  // Also read the regular prices of the items' own records (snapsOf), not only
  // what the comparison needs.
  ownPrices?: boolean;
  // What the caller holds already: the nightly count reads whole tables once.
  // `offers` = every live, publicly visible offer of a kind that counts.
  known?: { links?: LinkGraph; verdictOf?: VerdictLookup; freshChains?: FreshChains; offers?: LiveOffer[] };
};

// A store's item filed on a product record, with the store's own name for it.
type ItemOnRecord = { productId: string; supermarket: string; chainItemcode: string; itemName: string | null };
const ITEM_ON_RECORD = { productId: true, supermarket: true, chainItemcode: true, itemName: true };

// Long lists in pieces, three at a time: a page or a list is one piece, a night 40.
const PIECE = 500;
async function inPieces<T, R>(all: T[], read: (piece: T[]) => Promise<R[]>): Promise<R[]> {
  const pieces: T[][] = [];
  for (let i = 0; i < all.length; i += PIECE) pieces.push(all.slice(i, i + PIECE));
  const out: R[][] = new Array(pieces.length);
  let next = 0;
  await Promise.all([0, 1, 2].map(async () => {
    while (next < pieces.length) { const i = next++; out[i] = await read(pieces[i]); }
  }));
  return out.flat();
}

const push = <T>(map: Map<string, T[]>, key: string, value: T) => {
  const list = map.get(key);
  if (list) list.push(value); else map.set(key, [value]);
};
const refOf = (chain: string, code: string) => itemKey({ chain, code });

export async function loadRivals(prisma: ComparisonReader, sources: RivalSource[], { now = new Date(), paid = PAID_AT_THE_TILL, ownPrices = false, known = {} }: Options = {}) {
  // Items at other stores confirmed to be this same product (lib/item-links:
  // barcode, AI check once per pair of item codes, or the owner), though they
  // sit on another product record because each store named it differently.
  const links = known.links ?? await loadLinksFor(prisma, sources.map((s) => ({ chain: s.supermarket, code: s.chainItemcode })));
  const linkedOf = new Map(sources.map((s) => [
    s.key,
    linkedItems(links, { chain: s.supermarket, code: s.chainItemcode }).filter((l) => l.chain !== s.supermarket),
  ]));
  const linkedRefs = [...new Map([...linkedOf.values()].flat().map((r) => [itemKey(r), r])).values()];
  const pids = [...new Set(sources.map((s) => s.productId).filter((p): p is string => !!p))];
  const itemsWhere = (refs: ItemRef[]) => ({ OR: refs.map((r) => ({ supermarket: r.chain, chainItemcode: r.code })) });

  // Live, publicly visible offers on the items' products and linked items; and
  // the product records the linked items are filed on.
  const offersWhere = (or: object[]) => prisma.discount.findMany({
    where: withPublicDealVisibility({ AND: [paid], isActive: true, validUntil: { gt: now }, OR: or }),
    select: { id: true, productId: true, productName: true, supermarket: true, chainItemcode: true, discountedPrice: true, description: true },
  }) as Promise<LiveOffer[]>;
  const [candidates, mappings] = await Promise.all([
    known.offers ?? inPieces<object, LiveOffer>([
      ...(pids.length > 0 ? [{ productId: { in: pids } }] : []),
      ...linkedRefs.map((r) => ({ supermarket: r.chain, chainItemcode: r.code })),
    ], offersWhere),
    inPieces<ItemRef, ItemOnRecord>(linkedRefs, (refs) => prisma.chainProductMapping.findMany({ where: itemsWhere(refs), select: ITEM_ON_RECORD })),
  ]);
  const byPid = new Map<string, LiveOffer[]>();
  const byItem = new Map<string, LiveOffer[]>();
  for (const c of new Map(candidates.map((o) => [o.id, o])).values()) {
    if (c.productId) push(byPid, c.productId, c);
    if (c.chainItemcode && c.supermarket) push(byItem, refOf(c.supermarket, c.chainItemcode), c);
  }
  const clusterOf = (s: RivalSource) => (s.productId ? byPid.get(s.productId) ?? [] : []).filter((o) => o.id !== s.offerId);
  const linkedOffersOf = (s: RivalSource) =>
    (linkedOf.get(s.key) ?? []).flatMap((l) => byItem.get(itemKey(l)) ?? []).filter((o) => o.id !== s.offerId);

  // Regular shelf prices: the records with a barcode, and each linked item's
  // record. Only prices the store still had lately (lib/shelf-comparison), of
  // stores whose catalogue is alive (lib/feed-freshness): a stable price has no
  // recent row, so when it was written says nothing.
  const productOfItem = new Map(mappings.map((m) => [refOf(m.supermarket, m.chainItemcode), m.productId]));
  const shelfPids = sources.flatMap((s) => (s.productId && (ownPrices || s.barcode) ? [s.productId] : []));
  const snapPids = [...new Set([...shelfPids, ...productOfItem.values()])];
  const [freshChains, rawSnaps, offerVerdictOf] = await Promise.all([
    known.freshChains ?? loadFreshShelfChains(prisma, now),
    inPieces<string, Snap>(snapPids, (ids) => prisma.priceSnapshot.findMany({
      where: { productId: { in: ids }, kind: 'normal', AND: [seenLatelyWhere(now)] },
      select: { productId: true, supermarket: true, price: true, recordedAt: true, lastSeenAt: true, chainItemcode: true },
    })),
    known.verdictOf ?? loadVerdictLookup(prisma, sources.flatMap((s) => {
      const side = { chain: s.supermarket, code: s.chainItemcode, name: s.productName };
      return [...clusterOf(s), ...linkedOffersOf(s)].map((o) =>
        pairKeyOf(side, { chain: o.supermarket, code: o.chainItemcode, name: o.productName }));
    })),
  ]);
  // A reading without an item code is the store's one item on that record
  // (withItemCodes): it then passes the same name, size and verdict checks.
  const uncoded = [...new Set(rawSnaps.filter((sn) => !sn.chainItemcode).map((sn) => sn.productId))];
  const itemsOnRecords = await inPieces<string, ItemOnRecord>(uncoded, (ids) =>
    prisma.chainProductMapping.findMany({ where: { productId: { in: ids } }, select: ITEM_ON_RECORD }));
  const snaps = withItemCodes(rawSnaps, onlyItemCodes(itemsOnRecords));
  const snapsOf = new Map<string, Snap[]>();
  for (const sn of snaps) push(snapsOf, sn.productId, sn);

  // The store's own name for each reading's item: a regular price whose item
  // states another net size is not a comparison (a Σκλαβενίτης 1kg tub was shown
  // beside 500g tubs filed on the same product). Still without a code (several
  // items of the store on one record): the product's own name.
  const nameOfItem = new Map([...mappings, ...itemsOnRecords].map((m) => [refOf(m.supermarket, m.chainItemcode), m.itemName]));
  const unnamed = [...new Map(snaps.flatMap((sn): [string, ItemRef][] => {
    if (!sn.supermarket || !sn.chainItemcode) return [];
    const key = refOf(sn.supermarket, sn.chainItemcode);
    return nameOfItem.has(key) ? [] : [[key, { chain: sn.supermarket, code: sn.chainItemcode }]];
  })).values()];
  const codeless = [...new Set(snaps.filter((sn) => !sn.chainItemcode).map((sn) => sn.productId))];
  const [itemNames, productNames] = await Promise.all([
    inPieces<ItemRef, ItemOnRecord>(unnamed, (refs) => prisma.chainProductMapping.findMany({ where: itemsWhere(refs), select: ITEM_ON_RECORD })),
    inPieces<string, { id: string; name: string }>(codeless, async (ids) => prisma.product?.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) ?? []),
  ]);
  for (const m of itemNames) nameOfItem.set(refOf(m.supermarket, m.chainItemcode), m.itemName);
  const nameOfProduct = new Map(productNames.map((p) => [p.id, p.name]));
  const snapshotName = (sn: { supermarket: string | null; chainItemcode?: string | null; productId?: string }) =>
    sn.supermarket && sn.chainItemcode
      ? nameOfItem.get(refOf(sn.supermarket, sn.chainItemcode)) ?? null
      : (sn.productId ? nameOfProduct.get(sn.productId) ?? null : null);

  // The linked item's own price only: a mixed product record holds other items
  // too (Barilla Τορτελίνια με Τυρί showed My Market's Cannelloni, 12-06).
  const linkedSnapsOf = (s: RivalSource) => (linkedOf.get(s.key) ?? []).flatMap((l) => {
    const pid = productOfItem.get(itemKey(l));
    return pid ? ownItemSnapshots((snapsOf.get(pid) ?? []).filter((sn) => sn.supermarket === l.chain), l.code) : [];
  });
  const clusterSnapsOf = (s: RivalSource) => (s.productId ? snapsOf.get(s.productId) ?? [] : []);

  // Verdicts on the regular prices' pairs too: an explicit «different» hides those.
  const shelfVerdictOf = known.verdictOf ?? await loadVerdictLookup(prisma, sources.flatMap((s) => {
    const side = { chain: s.supermarket, code: s.chainItemcode, name: s.productName };
    return [...clusterSnapsOf(s), ...linkedSnapsOf(s)]
      .filter((sn) => sn.supermarket && sn.chainItemcode && sn.supermarket !== s.supermarket)
      .map((sn) => pairKeyOf(side, { chain: sn.supermarket as string, code: sn.chainItemcode as string, name: null }));
  }));
  const verdictOf = (k: string) => offerVerdictOf(k) ?? shelfVerdictOf(k);

  const rivals = new Map<string, RivalRow[]>();
  // The lowest price of an offer that is filed as this same product at a store the
  // comparison leaves out, because the names did not prove it. We do not show it, and
  // we do not say «το φθηνότερο» over it either: 24 products did (2027-01-01, Septona
  // Νο4: «φθηνότερο» at 8,88 € while Bazaar had it at 8,85 €).
  const unproven = new Map<string, number>();
  for (const s of sources) {
    rivals.set(s.key, comparisonRivals({
      source: s,
      clusterOffers: clusterOf(s),
      barcodeBacked: Boolean(s.barcode),
      snapshots: clusterSnapsOf(s),
      freshChains,
      verdictOf,
      linkedOffers: linkedOffersOf(s),
      linkedSnapshots: linkedSnapsOf(s),
      snapshotName,
      now,
    }));
    const shown = new Set(rivals.get(s.key)!.map((r) => r.supermarket));
    const side = { chain: s.supermarket, code: s.chainItemcode, name: s.productName };
    for (const o of [...clusterOf(s), ...linkedOffersOf(s)]) {
      if (!o.supermarket || o.supermarket === s.supermarket || shown.has(o.supermarket) || o.discountedPrice == null) continue;
      if (verdictOf(pairKeyOf(side, { chain: o.supermarket, code: o.chainItemcode, name: o.productName })) === 'different') continue;
      unproven.set(s.key, Math.min(unproven.get(s.key) ?? Infinity, o.discountedPrice));
    }
  }
  return { rivals, unproven, freshChains, snapsOf };
}
