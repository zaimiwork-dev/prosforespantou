import { describe, expect, it } from 'vitest';
import { POPULAR_MIN_STORES, rankPopular } from './popular';

const row = (id: string, productId: string, supermarket: string, discountedPrice: number, hotScore = 0) =>
  ({ id, productId, supermarket, discountedPrice, productName: id, hotScore });

describe('rankPopular', () => {
  const stores = new Map([['milk', 8], ['pasta', 9], ['niche', 1], ['tuna', POPULAR_MIN_STORES], ['softener', 9]]);

  it('ranks by how many stores sell the product and drops what few stores sell', () => {
    const out = rankPopular([row('a', 'tuna', 'ab', 1.9), row('b', 'pasta', 'lidl', 0.9), row('c', 'niche', 'ab', 2)], stores);
    expect(out.map((r) => r.productId)).toEqual(['pasta', 'tuna']);
  });

  it('counts 7, 8 and 9 stores as «everywhere», then puts the staple first', () => {
    const out = rankPopular([row('a', 'softener', 'ab', 6.4, 20), row('b', 'milk', 'lidl', 0.99, 45)], stores);
    expect(out.map((r) => r.productId)).toEqual(['milk', 'softener']);
  });

  it('keeps one offer per product, the cheapest', () => {
    const out = rankPopular([row('a', 'milk', 'ab', 1.2), row('b', 'milk', 'lidl', 0.99), row('c', 'milk', 'masoutis', 1.05)], stores);
    expect(out.map((r) => r.id)).toEqual(['b']);
  });

  it("puts what our shoppers picked first, even when few stores sell it", () => {
    const out = rankPopular([row('a', 'pasta', 'ab', 0.9), row('b', 'niche', 'ab', 2)], stores, new Map([['niche', 40]]));
    expect(out.map((r) => r.productId)).toEqual(['niche', 'pasta']);
  });

  it('breaks ties by the hot score, then the id', () => {
    const s = new Map([['x', 6], ['y', 6], ['z', 6]]);
    const out = rankPopular([row('c', 'z', 'ab', 1, 5), row('b', 'y', 'ab', 1, 9), row('a', 'x', 'ab', 1, 5)], s);
    expect(out.map((r) => r.productId)).toEqual(['y', 'x', 'z']);
  });
});
