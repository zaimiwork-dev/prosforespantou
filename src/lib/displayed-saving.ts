// The saving the CARD prints for an offer: the was-price the store published,
// else the guarded «κανονικά ~X €» (lib/baseline-price). Anything that ranks by
// saving reads it here, so a list never promises a number the card does not show.
// Pure and strip-safe: the nightly score (scripts/recompute-hotness.mjs) uses it too.
import { baselineForCard } from './baseline-price.ts';

export type Saving = { percent: number; euros: number };

export function displayedSaving(row: {
  discountedPrice: number;
  originalPrice?: number | null;
  discountPercent?: number | null;
  baselinePrice?: number | null;
  impliedPercent?: number | null;
  baselineAt?: Date | string | null;
}): Saving | null {
  const price = row.discountedPrice;
  if (!(price > 0)) return null;
  if (row.originalPrice != null && row.originalPrice > price) {
    const percent = row.discountPercent ?? Math.round((1 - price / row.originalPrice) * 100);
    return percent > 0 ? { percent, euros: row.originalPrice - price } : null;
  }
  const baseline = baselineForCard(row);
  return baseline ? { percent: baseline.percent, euros: baseline.price - price } : null;
}
