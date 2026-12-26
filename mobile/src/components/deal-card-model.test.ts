import { describe, expect, it } from 'vitest';
import { usualPriceOf } from './deal-card-model';

const baseline = { price: 3.2, percent: 20, checkedAt: null };

describe('usualPriceOf', () => {
  it('shows what it usually costs next to an offer without an old price', () => {
    expect(usualPriceOf({ originalPrice: null, points: false, baseline })).toBe(3.2);
    expect(usualPriceOf({ originalPrice: 4, points: false, baseline })).toBeNull();
    expect(usualPriceOf({ originalPrice: null, points: false, baseline: null })).toBeNull();
  });
  it('never on a points offer: its price is the regular one', () => {
    expect(usualPriceOf({ originalPrice: null, points: true, baseline })).toBeNull();
  });
});
