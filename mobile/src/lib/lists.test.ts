import { describe, expect, it } from 'vitest';
import type { DealCard } from '@/lib/api';
import { arrangeDeals, dedupeCards } from '@/lib/lists';

// Proves both path aliases resolve under vitest: '@/…' (the app) and, through
// lists.ts, '@shared/…' (the website's src/lib).
describe('dedupeCards', () => {
  it('returns an empty list unchanged', () => {
    expect(dedupeCards([])).toEqual([]);
  });
});

// A new object per card on every page made each card on screen draw again.
describe('the cards themselves pass through', () => {
  const card = (id: string, name: string, category: string) => ({ id, productId: null, name, title: name, chain: 'ab', price: 1, category }) as unknown as DealCard;
  it('as the same objects, in every sort', () => {
    const cards = [card('1', 'Γάλα πλήρες 1L', 'Γαλακτοκομικά'), card('2', 'Απορρυπαντικό πιάτων', 'Καθαριότητα')];
    for (const out of [arrangeDeals(cards, 'hot'), arrangeDeals(cards, 'newest'), dedupeCards(cards)]) {
      expect(out).toHaveLength(2);
      for (const c of out) expect(cards.some((x) => x === c)).toBe(true);
    }
  });
});
