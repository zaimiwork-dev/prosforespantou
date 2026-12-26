import { describe, expect, it, vi } from 'vitest';
import { MAX_VIEWED, clearRecentlyViewed, pushViewed, recordView, stillOn, type ViewedOffer } from './recently-viewed';

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));


const v = (id: string, viewedAt = 0): ViewedOffer => ({ id, productId: null, name: id, chain: 'ab', price: 1, imageUrl: null, viewedAt });

describe('pushViewed', () => {
  it('puts the newest first', () => {
    expect(pushViewed([v('a')], v('b')).map((x) => x.id)).toEqual(['b', 'a']);
  });
  it('de-duplicates by id, moving a re-opened offer to the top', () => {
    expect(pushViewed([v('a'), v('b'), v('c')], v('b', 9)).map((x) => x.id)).toEqual(['b', 'a', 'c']);
  });
  it('keeps only the last 20', () => {
    let l: ViewedOffer[] = [];
    for (let i = 0; i < 25; i++) l = pushViewed(l, v(`o${i}`));
    expect(l).toHaveLength(MAX_VIEWED);
    expect(l[0].id).toBe('o24');
    expect(l[19].id).toBe('o5');
  });
});

describe('stillOn', () => {
  const NOW = Date.parse('2026-12-25T10:00:00Z');
  const DAY = 86_400_000;
  it('leaves out an offer whose end has passed: its price is no longer true', () => {
    expect(stillOn([{ ...v('a', NOW), validUntil: '2026-12-24T21:59:59Z' }, { ...v('b', NOW), validUntil: '2026-12-30T21:59:59Z' }], NOW).map((x) => x.id)).toEqual(['b']);
  });
  it('keeps one saved without an end (older app) for two weeks', () => {
    expect(stillOn([v('new', NOW - 3 * DAY), v('old', NOW - 15 * DAY)], NOW).map((x) => x.id)).toEqual(['new']);
  });
});

describe('store', () => {
  it('records and clears', async () => {
    await recordView({ id: 'x', productId: 'p', name: 'X', title: 'Χ', chain: 'lidl', price: 2, imageUrl: null });
    await clearRecentlyViewed();
  });
});
