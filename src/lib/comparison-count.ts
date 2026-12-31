// Which prices of OTHER stores stand beside an item, and what follows from them:
// how many stores («Τιμές σε N καταστήματα») and whether it is the cheapest.
// The only place with these checks: the offer's page, the lists and the nightly
// count all get their rows here, gathered by lib/store-comparison.

// Explicit .ts extensions: this module is imported by node-run scripts
// (recompute-comparison-counts.mjs) where type-stripping needs them.
import { sameProvenPack, sameSize } from './packaging.ts';
import { nameBeside, sameNetSize, sameTin } from './pack-info.ts';
import { filterComparable } from './offer-similarity.ts';
import { eachWithGift } from './offer-unit.ts';
import { pickShelfRows, type ShelfSnapshotInput } from './shelf-comparison.ts';
import type { FreshChains } from './feed-freshness.ts';
import { filterByVerdict, pairKeyOf, type VerdictLookup } from './comparison-verdict.ts';

export type ComparisonCandidate = {
  // Offer id — only used to drop an offer that is both in the cluster and linked.
  id?: string;
  productName: string;
  supermarket: string | null;
  // The chain's own item code — the key of its AI verdicts (lib/comparison-verdict).
  chainItemcode?: string | null;
  // The offer price the sheet prints for this row (Discount.discountedPrice).
  discountedPrice?: number | null;
  // The store's words on it («2+1 Δώρο»).
  description?: string | null;
};

// One row the comparison sheet renders for ANOTHER chain.
export type RivalRow = {
  supermarket: string;
  price: number | null;
  rowType: 'offer' | 'shelf';
  // Offer rows with a gift: what one costs when all are taken («2+1» at 0,78 € → 0,52 €).
  each?: number;
  // The rival offer (offer rows whose candidate carried an id) — lets the
  // shopping list link to it (lib/list-prices).
  offerId?: string;
  // The store's own name for the item (offer name / item name), when known —
  // the app prints it on the item page's price rows (persona round 5: «I can't
  // verify it is the same product»). Optional; display only.
  name?: string | null;
  // Shelf rows: the store's item code, so the app can open that item (r8).
  code?: string | null;
  // Shelf rows: when the price last moved, and when the store last had it.
  recordedAt?: string;
  checkedAt?: string;
};

type ComparisonArgs = {
  source: ComparisonCandidate;
  // Active, publicly-visible offers on the same matched product cluster,
  // EXCLUDING the source row itself (caller applies visibility + activity).
  clusterOffers: ComparisonCandidate[];
  barcodeBacked?: boolean;
  // kind='normal' snapshots for the cluster's productIds (feed freshness +
  // chain exclusions are enforced here via pickShelfRows).
  snapshots?: ShelfSnapshotInput[];
  // The store's name for a snapshot's item (by its chain item code), when
  // known: a regular price whose item states another net size is not a
  // comparison (sameNetSize). Without it, no size check on shelf rows.
  snapshotName?: (snap: ShelfSnapshotInput & { chainItemcode?: string | null }) => string | null | undefined;
  // Chains whose catalog feed is alive (lib/feed-freshness). 
  freshChains?: FreshChains;
  // AI verdicts on cross-chain pairs (lib/comparison-verdict loadVerdictLookup,
  // whole table). Must be passed by the nightly count: without it every pair
  // counts as "not judged yet", which 'require-same' hides.
  verdictOf?: VerdictLookup;
  // Cross-chain item links (lib/item-links): live offers of items confirmed
  // to be this same product at other chains, and the regular-price snapshots
  // of each linked item AT ITS OWN CHAIN.
  linkedOffers?: ComparisonCandidate[];
  linkedSnapshots?: ShelfSnapshotInput[];
  now?: Date;
};

// The rows the sheet shows for other chains, with their prices.
export function comparisonRivals({
  source,
  clusterOffers,
  barcodeBacked = false,
  snapshots = [],
  freshChains = new Map(),
  verdictOf = () => undefined,
  linkedOffers = [],
  linkedSnapshots = [],
  snapshotName,
  now = new Date(),
}: ComparisonArgs): RivalRow[] {
  const rows: RivalRow[] = [];
  const seenIds = new Set<string>();
  const pool = [...clusterOffers, ...linkedOffers].filter((d) => {
    if (!d.id) return true;
    if (seenIds.has(d.id)) return false;
    seenIds.add(d.id);
    return true;
  });

  // Offer rows: pack guard, then the AI verdicts, then the variant/quantity/
  // similarity/per-chain-best filter, then the 8-row cap.
  // Other chains only: a second item of the shopper's own chain is unverified.
  // An ΑΒ «Ψωμί Τοστ Ολικής Άλεσης 720g» at 1,63 € was shown as «ΦΘΗΝΟΤΕΡΑ» on
  // another ΑΒ «Ψωμί Τοστ Ολικής Άλεσης 720g» at 1,93 € (its names carry no maker).
  const sideOf = (d: ComparisonCandidate) => ({ chain: d.supermarket, code: d.chainItemcode, name: d.productName });
  // Items in the source's same-item GROUP (lib/item-links: barcode, name-exact,
  // AI or owner links) are proven the same product: they skip the name guard
  // and the per-pair verdict requirement — only an explicit «different» on the
  // pair hides one. The guards stay for rows that only share a product record
  // (mappings can be wrong). Before (2026-12-03) a Quaker known at six stores
  // showed one: Γαλαξίας's abbreviated name failed the guard, Μασούτης was two
  // links away.
  const linkedKeys = new Set(linkedOffers.filter((d) => d.supermarket && d.chainItemcode).map((d) => `${d.supermarket}#${d.chainItemcode}`));
  const isLinked = (d: ComparisonCandidate) => Boolean(d.supermarket && d.chainItemcode && linkedKeys.has(`${d.supermarket}#${d.chainItemcode}`));
  const sizedRows = pool.filter((d) =>
    d.supermarket !== source.supermarket && (isLinked(d) ? sameProvenPack : sameSize)(source.productName, d.productName));
  const trusted = sizedRows.filter((d) => isLinked(d) && verdictOf(pairKeyOf(sideOf(source), sideOf(d))) !== 'different');
  const vetted = filterByVerdict(sideOf(source), sizedRows.filter((d) => !isLinked(d)), sideOf, verdictOf);
  const guarded = filterComparable(
    source.productName,
    vetted,
    (d) => d.productName,
    (d) => d.supermarket
  );
  // One row per store (its cheapest), at most eight.
  const comparable = cheapestPerChain([...trusted, ...guarded]).slice(0, 8);
  for (const d of comparable) {
    if (d.supermarket && d.supermarket !== source.supermarket) {
      const gift = eachWithGift(d.productName, d.description, d.discountedPrice);
      rows.push({ supermarket: d.supermarket, price: d.discountedPrice ?? null, rowType: 'offer', ...(gift ? { each: gift.each } : {}), ...(d.id ? { offerId: d.id } : {}), name: nameBeside(source.productName, d.productName) });
    }
  }

  // Shelf rows from two trusted sources: the barcode
  // cluster's snapshots (GTIN-verified), and each linked item's regular price
  // at its own chain (the link is a checked same-item verdict). Excluded chains
  // are the source chain plus EVERY chain that had an offer
  // (cluster or linked), even one the guards dropped.
  // An explicit «different» on the pair hides a shelf row too (12-04: Barilla
  // Τορτελίνια showed My Market's Cannelloni at its regular price).
  // Cluster snapshots pass the same flavour/variant/similarity guard as offer
  // rows (filterComparable) when their item name is known: a mis-filed item on
  // the product record (Barilla Τορτελίνια με Τυρί ← My Market's Προσούτο &
  // Τυρί, 12-04) is not the same product. Linked items are judged already.
  const named = (sn: ShelfSnapshotInput) => (snapshotName ? snapshotName(sn) : null);
  const clusterShelf = barcodeBacked
    ? [
        ...filterComparable(source.productName, snapshots.filter((sn) => named(sn)), (sn) => named(sn), (sn) => sn.supermarket),
        ...snapshots.filter((sn) => !named(sn)),
      ]
    : [];
  const sized = (sn: ShelfSnapshotInput) => !snapshotName || sameNetSize(source.productName, snapshotName(sn));
  const shelfSnaps = [...clusterShelf.filter(sized), ...linkedSnapshots.filter((sn) => sized(sn) || sameTin(source.productName, named(sn)))]
    .filter((sn) => {
      const code = (sn as { chainItemcode?: string | null }).chainItemcode;
      if (!sn.supermarket || !code) return true;
      return verdictOf(pairKeyOf(sideOf(source), { chain: sn.supermarket, code, name: snapshotName?.(sn) ?? null })) !== 'different';
    });
  if (shelfSnaps.length > 0) {
    const excludedChains = new Set<string>();
    if (source.supermarket) excludedChains.add(source.supermarket);
    for (const d of pool) if (d.supermarket) excludedChains.add(d.supermarket);
    for (const row of pickShelfRows({ snapshots: shelfSnaps.map((sn) => ({ ...sn, name: snapshotName ? snapshotName(sn) ?? null : null })), excludedChains, freshChains, now })) {
      rows.push({ supermarket: row.supermarket, price: row.price, rowType: 'shelf', name: nameBeside(source.productName, row.name), ...(row.code ? { code: row.code } : {}), recordedAt: row.recordedAt, checkedAt: row.checkedAt });
    }
  }

  return rows;
}

// One candidate per store: the cheapest (ties keep the first).
export function cheapestPerChain<T extends { supermarket: string | null; discountedPrice?: number | null }>(rows: T[]): T[] {
  const best = new Map<string, T>();
  for (const d of rows) {
    const k = d.supermarket ?? '';
    const cur = best.get(k);
    if (!cur || (d.discountedPrice ?? Infinity) < (cur.discountedPrice ?? Infinity)) best.set(k, d);
  }
  return [...best.values()].sort((a, b) => (a.discountedPrice ?? Infinity) - (b.discountedPrice ?? Infinity));
}

export function comparisonChainCount(args: ComparisonArgs): number {
  return new Set(comparisonRivals(args).map((r) => r.supermarket)).size;
}

// «Cheapest here» (W3a, 2026-09-16): the source offer costs no more than ANY
// row its comparison sheet shows for another chain — rival offers and rival
// shelf prices alike (the pack guard already made the sizes equal). Needs at
// least one dearer rival: with nothing to beat, or the same price everywhere,
// there is no claim. A rival row with an unknown price blocks the claim rather
// than being skipped, and so does one that gives it for less with a gift («2+1» at
// the same price, 2026-12-31); `sourceEach`: the same for the offer itself. Stores may tie at the lowest price, so whoever prints this
// says «το φθηνότερο σε N», never «φθηνότερο από N άλλα».
export const CHEAPEST_EPSILON = 0.005;

export function isCheapestInCluster(sourcePrice: number | null | undefined, rivals: RivalRow[], sourceEach: number | null = null): boolean {
  if (sourcePrice == null || !Number.isFinite(sourcePrice) || sourcePrice <= 0) return false;
  if (rivals.length === 0) return false;
  if (rivals.some((r) => r.each != null && r.each < (sourceEach ?? sourcePrice) - CHEAPEST_EPSILON)) return false;
  return rivals.every((r) => r.price != null && Number.isFinite(r.price) && sourcePrice <= r.price + CHEAPEST_EPSILON)
    && rivals.some((r) => r.price != null && r.price > sourcePrice + CHEAPEST_EPSILON);
}
