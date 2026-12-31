import { describe, it, expect } from 'vitest';
import { computeVerdict, isPositiveVerdict, normalReference } from './price-verdict';

describe('computeVerdict', () => {
  it('returns null verdict with no history', () => {
    expect(computeVerdict(5, []).verdict).toBeNull();
    expect(computeVerdict(null, [1, 2, 3]).verdict).toBeNull();
  });

  it('marks "lowest" when current is at or below the recorded low', () => {
    const r = computeVerdict(6.99, [7.42, 7.2, 6.99, 7.1]);
    expect(r.verdict).toBe('lowest');
    expect(r.min).toBe(6.99);
    expect(r.percentAboveMin).toBe(0);
  });

  it('does NOT mark "lowest" one cent above the recorded low, whatever the float says', () => {
    // 3.5 - 3.49 = 0.00999…, 1.5 - 1.49 = 0.01000…: the same cent.
    expect(computeVerdict(3.5, [3.49, 3.79, 3.99]).verdict).toBe('good');
    expect(computeVerdict(1.5, [1.49, 1.69, 1.79]).verdict).toBe('good');
    expect(computeVerdict(3.49, [3.49, 3.79, 3.99]).verdict).toBe('lowest');
    // And a price that moved by one cent is a flat history in both.
    expect(computeVerdict(3.49, [3.49, 3.5, 3.5]).verdict).toBeNull();
    expect(computeVerdict(1.49, [1.49, 1.5, 1.5]).verdict).toBeNull();
  });

  it('does NOT mark "lowest" when current is above the series (the 7.73€ bug)', () => {
    // Cross-chain history low 6.99, but THIS offer is 7.73 — must not be "lowest".
    const r = computeVerdict(7.73, [6.99, 7.2, 7.42]);
    expect(r.verdict).not.toBe('lowest');
    expect(isPositiveVerdict(r.verdict)).toBe(false); // stays silent, never lies
    expect(r.percentAboveMin).toBeGreaterThan(5);
  });

  it('marks "good" within 5% of the low', () => {
    const r = computeVerdict(7.2, [6.99, 7.5, 8.0]); // 3% over min
    expect(r.verdict).toBe('good');
    expect(isPositiveVerdict(r.verdict)).toBe(true);
  });

  it('is not "lowest" when an older price, outside the window, was lower', () => {
    // My Market Pampers Premium Care (2026-12-31): 13,99 € in the window, 13,47 € in August.
    expect(computeVerdict(13.99, [27.22, 13.99, 27.22], { everMin: 13.47 }).verdict).toBe('good');
    expect(computeVerdict(13.99, [27.22, 13.99, 27.22], { everMin: 13.99 }).verdict).toBe('lowest');
    expect(computeVerdict(13.99, [27.22, 13.99, 27.22], { everMin: null }).verdict).toBe('lowest');
  });

  it('is not "good" at the price the item usually has', () => {
    // VIVA χυμός: 1,47 € once, 1,49 € since: nothing is «κάτω από το συνηθισμένο».
    expect(isPositiveVerdict(computeVerdict(1.49, [1.47, 1.49, 1.49]).verdict)).toBe(false);
    // Fa Men: 2,75 € while its ordinary price is 2,65 €.
    expect(isPositiveVerdict(computeVerdict(2.75, [2.75, 2.65, 2.9], { usual: 2.65 }).verdict)).toBe(false);
    expect(computeVerdict(2.7, [2.75, 2.65, 2.9], { usual: 2.9 }).verdict).toBe('good');
  });

  it('marks "high" clearly above average (no badge surfaced)', () => {
    const r = computeVerdict(10, [6, 6.5, 7]);
    expect(r.verdict).toBe('high');
    expect(isPositiveVerdict(r.verdict)).toBe(false);
  });

  it('ignores non-positive / non-finite prices', () => {
    const r = computeVerdict(5, [0, -1, NaN, 5, 6, 5.5]);
    expect(r.min).toBe(5);
    expect(r.verdict).toBe('lowest');
  });

  it('gives no verdict with fewer than 3 points (young-data honesty)', () => {
    const r = computeVerdict(5, [5, 6]);
    expect(r.verdict).toBeNull();
    expect(r.min).toBe(5); // stats still returned for the factual line
  });

  it('gives no verdict on a flat history (never a "deal")', () => {
    const r = computeVerdict(5, [5, 5, 5]);
    expect(r.verdict).toBeNull();
  });

  it('isPositiveVerdict only true for lowest/good', () => {
    expect(isPositiveVerdict('lowest')).toBe(true);
    expect(isPositiveVerdict('good')).toBe(true);
    expect(isPositiveVerdict('fair')).toBe(false);
    expect(isPositiveVerdict('meh')).toBe(false);
    expect(isPositiveVerdict('high')).toBe(false);
    expect(isPositiveVerdict(null)).toBe(false);
  });
});

describe('normalReference', () => {
  it('returns null when there are no snapshots at all', () => {
    expect(normalReference([])).toBeNull();
    expect(normalReference(null)).toBeNull();
  });

  it('returns null when the chain has only promo snapshots', () => {
    // No shelf baseline yet — better to show nothing than to pass a promo
    // price off as "what you normally pay".
    expect(normalReference([
      { price: 1.99, kind: 'mono' },
      { price: 2.10, kind: 'strikethrough' },
    ])).toBeNull();
  });

  it('ignores promo snapshots when shelf prices exist', () => {
    expect(normalReference([
      { price: 0.99, kind: 'mono' },
      { price: 2.49, kind: 'normal' },
      { price: 2.49, kind: 'normal' },
      { price: 2.59, kind: 'normal' },
    ])).toBe(2.49);
  });

  it('uses the median, so one mis-scraped outlier cannot move the reference', () => {
    expect(normalReference([
      { price: 2.40, kind: 'normal' },
      { price: 2.50, kind: 'normal' },
      { price: 99.0, kind: 'normal' },
    ])).toBe(2.5);
  });

  it('averages the middle pair for an even number of shelf prices', () => {
    expect(normalReference([
      { price: 2.00, kind: 'normal' },
      { price: 3.00, kind: 'normal' },
    ])).toBe(2.5);
  });

  it('treats a null kind as not-shelf (legacy rows predate the field)', () => {
    expect(normalReference([{ price: 2.49, kind: null }])).toBeNull();
  });

  it('drops non-positive prices', () => {
    expect(normalReference([
      { price: 0, kind: 'normal' },
      { price: 2.20, kind: 'normal' },
    ])).toBe(2.2);
  });
});
