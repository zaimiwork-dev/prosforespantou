// Honest "is this actually cheap?" verdict. Compares the price a shopper is
// ACTUALLY looking at (the offer's discountedPrice) against the recorded
// price-history distribution for that product. Pure + strip-safe so the .mjs
// precompute script can import it (same constraint as lib/hotness.ts and
// lib/categories.ts — no enums/namespaces/decorators).
//
// The cardinal rule: the verdict judges `current` (the displayed offer price),
// NOT the last snapshot in the series. The series can be cross-chain, so its
// last point may be a different store's price — judging against that produced
// false "lowest price" badges on offers that were actually the most expensive
// they'd ever been.

// Discount.priceVerdict can also hold 'usual', written by the nightly pass: an «offer» at the
// price the item always has at this store (lib/baseline-price isAtUsualPrice).
export type Verdict = 'lowest' | 'good' | 'fair' | 'meh' | 'high';

export interface VerdictResult {
  verdict: Verdict | null;
  min: number | null;
  max: number | null;
  avg: number | null;
  // Percent the current price sits above the window minimum (0 = at the low).
  percentAboveMin: number | null;
}

const EMPTY: VerdictResult = { verdict: null, min: null, max: null, avg: null, percentAboveMin: null };

// Positive verdicts are the only ones we surface as a badge — product decision:
// highlight good deals, stay silent on mediocre ones (never warn, never lie).
const POSITIVE = new Set<Verdict>(['lowest', 'good']);

export function isPositiveVerdict(v: Verdict | null | undefined): boolean {
  return !!v && POSITIVE.has(v);
}

// A verdict needs enough history to mean anything. With 1–2 points, "lowest
// price we've seen" is trivially true and dishonest (we've barely seen it).
// Matches the sparkline's own >=3 render threshold.
const MIN_POINTS = 3;

/**
 * SUPERSEDED for display (2026-09-16): the detail view, the card baseline and
 * the comparison sheet all use lib/baseline-price (the LATEST shelf price at a
 * live feed). Snapshots are written only on change, so a median lags price
 * moves. Kept for analysis scripts and its tests.
 *
 * The price this chain normally charges: the median of its `normal` (shelf)
 * snapshots. Returned separately from the series average because mixing shelf
 * and promo prices produces a number that describes neither — how many of each
 * we hold is an artefact of when the scrapers happened to run, not a fact about
 * the market. Phase 9 added PriceSnapshot.kind exactly to keep them apart.
 *
 * Median rather than mean so one mis-scraped outlier can't move the reference
 * a shopper is asked to judge a discount against.
 */
export function normalReference(
  snapshots: { price: number; kind?: string | null }[] | null | undefined
): number | null {
  if (!snapshots || snapshots.length === 0) return null;
  const shelf = snapshots
    .filter((s) => s.kind === 'normal' && Number.isFinite(s.price) && s.price > 0)
    .map((s) => s.price)
    .sort((a, b) => a - b);
  if (shelf.length === 0) return null;
  const mid = Math.floor(shelf.length / 2);
  const med = shelf.length % 2 ? shelf[mid] : (shelf[mid - 1] + shelf[mid]) / 2;
  return round2(med);
}

/**
 * @param current the offer price the shopper sees (Discount.discountedPrice)
 * @param prices  recorded prices over the window (PriceSnapshot.price[])
 * @param opts.minPoints minimum data points before a verdict is offered (default 3)
 * @param opts.everMin   the lowest price we hold for the item at this store, from any time.
 *   «Η χαμηλότερη τιμή που είχε εδώ» speaks of all of it, `prices` only of the window
 *   (2026-12-31: 1,107 of 4,591 such labels were beaten by an older price).
 * @param opts.usual     its ordinary price here, when known: an offer that is not under it
 *   is not «κάτω από το συνηθισμένο» (184 of 993 were not).
 */
export function computeVerdict(
  current: number | null | undefined,
  prices: number[],
  opts: { minPoints?: number; everMin?: number | null; usual?: number | null } = {}
): VerdictResult {
  if (current == null || !Number.isFinite(current) || !prices || prices.length === 0) {
    return EMPTY;
  }
  const clean = prices.filter((p) => Number.isFinite(p) && p > 0);
  if (clean.length === 0) return EMPTY;

  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const avg = clean.reduce((s, p) => s + p, 0) / clean.length;
  const epsilon = 0.01;
  // Under half a cent is the same price; one cent dearer is not «the lowest».
  const same = 0.005;

  const overMin = current - min;
  const overMinPct = min > 0 ? (overMin / min) * 100 : 0;

  const stats = {
    min: round2(min),
    max: round2(max),
    avg: round2(avg),
    percentAboveMin: Math.round(overMinPct * 10) / 10,
  };

  // Not enough history, or the price never moved → no honest verdict to give.
  // A flat history means "this is just the price", not a deal.
  const minPoints = opts.minPoints ?? MIN_POINTS;
  if (clean.length < minPoints || max - min < epsilon + same) {
    return { verdict: null, ...stats };
  }

  const beatenBefore = opts.everMin != null && current - opts.everMin >= same;
  const underUsual = current < avg - same && (opts.usual == null || current < opts.usual - same);

  let verdict: Verdict;
  if (overMin < same && !beatenBefore) verdict = 'lowest'; // at/below the lowest we've recorded
  else if (overMinPct <= 5 && underUsual) verdict = 'good'; // within 5% of the low, and below what it usually costs
  else if (current < avg) verdict = 'fair';           // cheaper than typical, but not a low
  else if (current <= avg + epsilon) verdict = 'meh'; // about average
  else verdict = 'high';                              // above average

  return { verdict, ...stats };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
