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
// Freshness (changed 2026-09-15): the gate used to be "snapshot younger than
// 14 days", which threw away ~96% of held shelf prices because snapshots are
// written only on price CHANGE — a stable price had no recent row. The gate is
// now "the chain's catalog feed is alive" (lib/feed-freshness.ts): a chain
// appears in `freshChains` when its last representative healthy catalog run
// is recent, and its latest snapshot — however old — is then current by
// construction. `maxAgeDays` remains only as a sanity cap.

import type { FreshChains } from './feed-freshness.ts';

// Sanity cap on snapshot age even for a fresh chain (a product the chain has
// not listed for half a year is not "on the shelf" at that price). Filters
// recordedAt = the day the price last CHANGED, so it must stay long.
export const SHELF_PRICE_MAX_AGE_DAYS = 180;

// A price shown with its date («τιμή της 09/08») must have been SEEN lately:
// every live chain's catalogue run re-stamps lastSeenAt daily (checked 12-04:
// every item-coded price seen within 30 days at all 8 stores), so a row not
// seen for a month is an item the store no longer lists (persona test r3:
// Lidl feta «τιμή της 09/08» in December). Filters lastSeenAt ?? recordedAt.
export const SHELF_LAST_SEEN_MAX_AGE_DAYS = 30;

export type ShelfSnapshotInput = {
  supermarket: string | null;
  price: number;
  recordedAt: Date | string;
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
  checkedAt: string; // ISO — when the chain's feed last confirmed its catalog
  name?: string | null;
  code?: string | null;
};

export function pickShelfRows({
  snapshots,
  excludedChains,
  freshChains,
  now = new Date(),
  maxAgeDays = SHELF_PRICE_MAX_AGE_DAYS,
}: {
  snapshots: ShelfSnapshotInput[];
  excludedChains: Iterable<string>;
  // chain → ISO of the run that proves its feed is alive. A chain absent here
  // renders NO shelf row, whatever its snapshots say.
  freshChains: FreshChains;
  now?: Date;
  maxAgeDays?: number;
}): ShelfRow[] {
  const excluded = new Set(excludedChains);
  const cutoff = now.getTime() - maxAgeDays * 24 * 60 * 60 * 1000;

  // Latest snapshot per FRESH chain.
  const latest = new Map<string, { price: number; at: number; name: string | null; code: string | null }>();
  for (const s of snapshots) {
    if (!s.supermarket || excluded.has(s.supermarket)) continue;
    if (!freshChains.has(s.supermarket)) continue;
    if (!(typeof s.price === 'number') || !Number.isFinite(s.price) || s.price <= 0) continue;
    const at = new Date(s.recordedAt).getTime();
    if (!Number.isFinite(at) || at < cutoff || at > now.getTime() + 60_000) continue;
    const prev = latest.get(s.supermarket);
    if (!prev || at > prev.at) latest.set(s.supermarket, { price: s.price, at, name: s.name ?? null, code: s.chainItemcode ?? null });
  }

  return [...latest.entries()]
    .map(([supermarket, v]): ShelfRow => ({
      rowType: 'shelf',
      id: `shelf:${supermarket}`,
      supermarket,
      price: v.price,
      recordedAt: new Date(v.at).toISOString(),
      checkedAt: freshChains.get(supermarket) as string,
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
// can be mixed up. Pure; used by the action, lib/list-prices and the nightly
// recompute (lockstep).
export function ownItemSnapshots<T extends { chainItemcode?: string | null }>(snaps: T[], code: string): T[] {
  const otherCode = snaps.some((sn) => sn.chainItemcode && sn.chainItemcode !== code);
  return snaps.filter((sn) => (sn.chainItemcode ? sn.chainItemcode === code : !otherCode));
}
