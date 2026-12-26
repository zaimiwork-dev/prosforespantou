// Shelf-price rows for the cross-chain comparison table (owner decision
// 2026-07-06): when another chain has NO active offer on the same product, we
// still show its latest recorded normal shelf price, labeled «Κανονική τιμή»
// with a checked-on date — instead of an empty/one-row table.
//
// Safety model (why this is comparison-safe without per-chain names):
// PriceSnapshot rows carry no chain-side product name, so the usual
// variant/pack guards can't run here. Callers therefore only request shelf
// rows for BARCODE-BACKED products (GTIN identity — the strong cluster), and
// this module enforces one-row-per-chain + chain exclusions + FEED FRESHNESS.
// kind='normal' rows are written exclusively by the catalog scrapers, never by
// offer ingest, so a promo price can never surface as a shelf price.
//
// Freshness, two gates:
//   1. the chain's catalog feed is alive (`freshChains`, lib/feed-freshness.ts);
//   2. the feed has SEEN this very price lately (`lastSeenAt`, stamped by every
//      catalogue run). Snapshots are written only when a price CHANGES, so the
//      day it was written says nothing: until 2026-12-22 the second gate was
//      «written at most 180 days ago», and from 12-11 (180 days after the first
//      catalogue runs) it hid ~14,900 prices that had simply never changed,
//      while 549 items their store had dropped months ago still read
//      «ελέγχθηκε» today.

import { SHELF_FEED_MAX_AGE_DAYS, type FreshChains } from './feed-freshness.ts';

// Every catalogue run re-stamps lastSeenAt on the prices it still finds: on
// 12-24 the last night's run had seen 91-97 % of them, and what it had not was
// gone from the store's list (Γαλαξίας dropped 514 items in one day). At 30 days
// such an item stayed on the offer page for weeks, and twelve offers lost the
// «φθηνότερα» mark to a price nobody could pay. So one price lives as long as a
// whole feed without a run does. Filters lastSeenAt ?? recordedAt.
export const SHELF_LAST_SEEN_MAX_AGE_DAYS = SHELF_FEED_MAX_AGE_DAYS;

const seenSince = (now: Date, maxAgeDays: number = SHELF_LAST_SEEN_MAX_AGE_DAYS) => new Date(now.getTime() - maxAgeDays * 86400000);
/** The same gate for a price_snapshots query. Inside AND: [...], it is an OR itself. */
export const seenLatelyWhere = (now: Date = new Date()) => ({
  OR: [{ lastSeenAt: { gte: seenSince(now) } }, { recordedAt: { gte: seenSince(now) } }],
});

export type ShelfSnapshotInput = {
  supermarket: string | null;
  price: number;
  recordedAt: Date | string;
  // The last catalogue run that still saw this price; without it only the
  // writing itself counts as seen.
  lastSeenAt?: Date | string | null;
  // The store's own name for the item, when known: the app prints its pack
  // size on the row (persona test r3: «does the other store's price buy the
  // same size?»). Optional; passed through.
  name?: string | null;
  // The store's own item code: lets the app open that item's page (persona
  // test r8, Ελένη: shelf rows could not be tapped to check the variant).
  chainItemcode?: string | null;
};

export type ShelfRow = {
  rowType: 'shelf';
  id: string;
  supermarket: string;
  price: number;
  recordedAt: string; // ISO — when the price last moved
  checkedAt: string; // ISO — when the chain's catalogue last had this price
  name?: string | null;
  code?: string | null;
};

export function pickShelfRows({
  snapshots,
  excludedChains,
  freshChains,
  now = new Date(),
  maxAgeDays,
}: {
  snapshots: ShelfSnapshotInput[];
  excludedChains: Iterable<string>;
  // chain → ISO of the run that proves its feed is alive. A chain absent here
  // renders NO shelf row, whatever its snapshots say.
  freshChains: FreshChains;
  now?: Date;
  // Another limit than the comparison's, for a price that is not claimed to be
  // payable today (lib/baseline-price).
  maxAgeDays?: number;
}): ShelfRow[] {
  const excluded = new Set(excludedChains);
  const cutoff = seenSince(now, maxAgeDays).getTime();

  // Latest price per FRESH chain, among those the chain still had lately.
  const latest = new Map<string, { price: number; at: number; seen: number; name: string | null; code: string | null }>();
  for (const s of snapshots) {
    if (!s.supermarket || excluded.has(s.supermarket)) continue;
    if (!freshChains.has(s.supermarket)) continue;
    if (!(typeof s.price === 'number') || !Number.isFinite(s.price) || s.price <= 0) continue;
    const at = new Date(s.recordedAt).getTime();
    if (!Number.isFinite(at) || at > now.getTime() + 60_000) continue;
    const seen = Math.max(at, s.lastSeenAt ? new Date(s.lastSeenAt).getTime() || 0 : 0);
    if (seen < cutoff) continue;
    const prev = latest.get(s.supermarket);
    // Two items of one store with prices of the same run: the cheaper one, so
    // that every reader picks the same whatever order the rows came in.
    if (!prev || at > prev.at || (at === prev.at && s.price < prev.price)) latest.set(s.supermarket, { price: s.price, at, seen, name: s.name ?? null, code: s.chainItemcode ?? null });
  }

  return [...latest.entries()]
    .map(([supermarket, v]): ShelfRow => ({
      rowType: 'shelf',
      id: `shelf:${supermarket}`,
      supermarket,
      price: v.price,
      recordedAt: new Date(v.at).toISOString(),
      checkedAt: new Date(v.seen).toISOString(),
      name: v.name,
      code: v.code,
    }))
    .sort((a, b) => a.price - b.price);
}

// A linked item's own regular prices among its product record's snapshots at
// its store. Links are item-to-item, but a mixed record holds other items too
// (Barilla Τορτελίνια ← My Market's Cannelloni + «Προσούτο & Τυρί», 12-06).
// Coded snapshots must be the item's code; code-less ones (Μασούτης, Bazaar
// write many) count only when no OTHER item code sits there — then nothing
// can be mixed up, and they leave here WITH the code: a row without one skips
// the store's own name, the size check and an explicit «different» verdict
// (2026-12-23: 6,324 of 20,992 regular-price rows did). Pure; used by the
// action, lib/list-prices and the nightly recompute (lockstep).
export function ownItemSnapshots<T extends { chainItemcode?: string | null }>(snaps: T[], code: string): T[] {
  const otherCode = snaps.some((sn) => sn.chainItemcode && sn.chainItemcode !== code);
  return snaps
    .filter((sn) => (sn.chainItemcode ? sn.chainItemcode === code : !otherCode))
    .map((sn) => (sn.chainItemcode ? sn : { ...sn, chainItemcode: code }));
}

/**
 * `product|store` → the one item code a store has on that product record; none
 * when it has several, or when we do not know the store's name for it (then the
 * product's own name stays the better statement of its size).
 */
export function onlyItemCodes(mappings: Iterable<{ productId: string; supermarket: string; chainItemcode: string; itemName: string | null }>): Map<string, string> {
  const items = new Map<string, Map<string, string | null>>();
  for (const m of mappings) {
    const k = `${m.productId}|${m.supermarket}`;
    items.set(k, (items.get(k) ?? new Map<string, string | null>()).set(m.chainItemcode, m.itemName));
  }
  const out = new Map<string, string>();
  for (const [k, codes] of items) {
    const [[code, name]] = codes;
    if (codes.size === 1 && name) out.set(k, code);
  }
  return out;
}

/** A reading without an item code gets it when its store has one item on that product record. */
export function withItemCodes<T extends { productId: string; supermarket: string | null; chainItemcode?: string | null }>(
  snaps: T[], codeAt: Map<string, string>,
): T[] {
  return snaps.map((sn) => {
    const code = sn.chainItemcode || !sn.supermarket ? undefined : codeAt.get(`${sn.productId}|${sn.supermarket}`);
    return code ? { ...sn, chainItemcode: code } : sn;
  });
}

// The regular prices of the item an OFFER is for. A leaflet offer carries a
// code of its own that no catalogue price has: then the readings count when
// they are all of one item, and none does when they are of several.
export function offerItemSnapshots<T extends { chainItemcode?: string | null }>(snaps: T[], code: string | null | undefined): T[] {
  const codes = new Set(snaps.flatMap((sn) => (sn.chainItemcode ? [sn.chainItemcode] : [])));
  if (code && codes.has(code)) return ownItemSnapshots(snaps, code);
  return codes.size <= 1 ? snaps : [];
}

// Every reading that MAY be of this item: evidence against a claim («the
// lowest here», «usually dearer»), so a reading without a code counts too.
export const possiblyItemSnapshots = <T extends { chainItemcode?: string | null }>(snaps: T[], code: string | null | undefined): T[] =>
  code ? snaps.filter((sn) => !sn.chainItemcode || sn.chainItemcode === code) : snaps;
