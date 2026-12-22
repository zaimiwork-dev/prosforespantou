import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/live-offers', () => ({ loadLiveOffers: async () => [] }));
vi.mock('@/lib/shared-list', () => ({ sharedList: (_name: string, build: () => unknown) => build }));

import { poolOf } from './similar-pool';

type Offer = Parameters<typeof poolOf>[0][number];
const offer = (id: string, category: string, hotScore: number, productName = `Προϊόν ${id}`) =>
  ({ id, category, hotScore, productName, productId: null, supermarket: 'ab', discountedPrice: 1, description: 'long text', imageUrl: 'x' }) as unknown as Offer;

describe('poolOf', () => {
  it('keeps each department apart, hottest first, the same order every time', () => {
    const offers = [offer('b', 'pantry', 5), offer('c', 'dairy', 9), offer('a', 'pantry', 5), offer('d', 'pantry', 8)];
    const pool = poolOf(offers);
    expect(pool.aisle.pantry.map((o) => o.id)).toEqual(['d', 'a', 'b']);
    expect(pool.aisle.dairy.map((o) => o.id)).toEqual(['c']);
    expect(poolOf([...offers].reverse())).toEqual(pool);
  });

  it('keeps 150 per department, and a lactose-free product however cold it is', () => {
    const many = Array.from({ length: 200 }, (_, i) => offer(`o${String(i).padStart(3, '0')}`, 'dairy', 1000 - i));
    const pool = poolOf([...many, offer('free', 'dairy', 0, 'Γάλα Χωρίς Λακτόζη 1lt')]);
    expect(pool.aisle.dairy).toHaveLength(150);
    expect(pool.aisle.dairy.some((o) => o.id === 'free')).toBe(false);
    expect(pool.lactoseFree.dairy.map((o) => o.id)).toEqual(['free']);
  });

  it('finds plant drinks in whatever department they are filed', () => {
    const pool = poolOf([offer('x', 'snacks', 1, 'Ρόφημα Αμυγδάλου 1lt'), offer('y', 'dairy', 2, 'Γάλα Αγελάδος 1lt')]);
    expect(pool.plant.map((o) => o.id)).toEqual(['x']);
  });

  it('carries only what the ranking reads', () => {
    const [row] = poolOf([offer('x', 'snacks', 1)]).aisle.snacks;
    expect(Object.keys(row).sort()).toEqual(['discountedPrice', 'hotScore', 'id', 'productId', 'productName', 'supermarket']);
  });
});
