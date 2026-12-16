// «Τα πιο δημοφιλή» — what people actually buy (owner 2026-12-16: «the
// δημοφιλή should actually be δημοφιλή and what people actually buy»).
//
// We have no till receipts, so "bought a lot" is read from the shelves: a
// supermarket gives shelf space only to what sells, so a product that most of
// the stores we follow carry (Δωδώνη γιαούρτι, Μάκβελ σπαγγέτι, Rio Mare τόνος
// — 8 of 9) is bought far more than one a single chain stocks. Measured
// 2026-12-16: of 17,030 live offers, 5,315 are on products sold by 5+ stores.
// Our own shoppers' clicks and list adds rank first once there are enough of
// them to mean something (feed-sections popularIsMeaningful).
//
// Pure, so the rail, the full page and the tests share one rule.

/** A product must be sold by at least this many stores to count as popular. */
export const POPULAR_MIN_STORES = 5;
/**
 * From this many stores a product is «sold everywhere»: 7, 8 or 9 of 9 is the
 * same signal, and among those the weekly-shop staple (the hot score weighs
 * milk, coffee, olive oil, detergent highest — lib/hotness) goes first, not
 * the water softener that happens to be in one more store.
 */
export const POPULAR_EVERYWHERE = 7;

export type PopularCandidate = {
  id: string;
  productId: string | null;
  supermarket: string | null;
  discountedPrice: number;
  productName: string;
  hotScore?: number | null;
  category?: string | null;
};

/**
 * One offer per product — its cheapest — ranked: what our shoppers picked
 * (distinct shoppers per product, only passed in when meaningful), then the
 * number of stores selling the product (7+ counted as one), then the hot score.
 * stores: productId → stores that sell it; picks: productId → shoppers.
 */
export function rankPopular<T extends PopularCandidate>(
  rows: T[],
  stores: Map<string, number>,
  picks: Map<string, number> = new Map(),
): T[] {
  const best = new Map<string, T>();
  for (const r of rows) {
    const pid = r.productId;
    if (!pid || !(r.discountedPrice > 0)) continue;
    if ((stores.get(pid) ?? 0) < POPULAR_MIN_STORES && !picks.has(pid)) continue;
    const b = best.get(pid);
    if (!b || r.discountedPrice < b.discountedPrice
      || (r.discountedPrice === b.discountedPrice && ((r.hotScore ?? 0) > (b.hotScore ?? 0) || ((r.hotScore ?? 0) === (b.hotScore ?? 0) && r.id < b.id)))) {
      best.set(pid, r);
    }
  }
  const p = (r: T) => picks.get(r.productId!) ?? 0;
  const s = (r: T) => Math.min(stores.get(r.productId!) ?? 0, POPULAR_EVERYWHERE);
  return [...best.values()].sort((a, b) =>
    p(b) - p(a) || s(b) - s(a) || (b.hotScore ?? 0) - (a.hotScore ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
