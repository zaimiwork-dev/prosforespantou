// vi.mock calls are hoisted by vitest; the imports below them are intentional.
/* eslint-disable import/first */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'prosfores-pantou:favourites:v1';
const mem = vi.hoisted(() => new Map<string, string>());
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async (k: string) => mem.get(k) ?? null, setItem: async (k: string, v: string) => void mem.set(k, v) },
}));
const track = vi.hoisted(() => vi.fn());
vi.mock('./analytics', () => ({ track }));

import type { WatchView } from './api';
import { addFavourite, asFavourite, bestNow, findFavourite, keptItems, putFavouriteBack, removeFavourite, type Favourite } from './favourites';

const milk = { chain: 'ab', code: '1', name: 'Γάλα 1L', productId: 'p1' };
const saved = () => JSON.parse(mem.get(KEY) ?? '[]') as Favourite[];
const watch = (chain: string, code: string, createdAt: string): WatchView => ({ id: `${chain}${code}`, chain, code, name: `${chain} ${code}`, onOffer: true, onDrop: true, targetPrice: null, startPrice: 2, chains: [], now: null, createdAt });

beforeEach(async () => {
  for (const f of saved()) await removeFavourite(f.key);
  track.mockClear();
});

describe('the heart', () => {
  it('keeps a product once, on the phone, and undoes a removal', async () => {
    expect(await addFavourite(milk)).toBe(true);
    expect(await addFavourite({ ...milk, offerId: 'o1' })).toBe(false);
    expect(saved()).toMatchObject([{ key: 'ab#1', chain: 'ab', code: '1', name: 'Γάλα 1L' }]);
    const [was] = saved();
    await removeFavourite('ab#1');
    expect(saved()).toEqual([]);
    await putFavouriteBack(was);
    await putFavouriteBack(was);
    expect(saved()).toEqual([was]);
    expect(track.mock.calls.map(([e]) => e)).toEqual(['favorite', 'unfavorite']);
  });

  it('is full on every screen of the same item, and of an old favourite that knows only its product', () => {
    const list = [asFavourite(milk, 1)];
    expect(findFavourite(list, { ...milk, offerId: 'o9' })).toBe(list[0]);
    expect(findFavourite(list, { chain: null, code: null, offerId: 'o9', name: 'x', also: [{ chain: 'lidl', code: '7' }, { chain: 'ab', code: '1' }] })).toBe(list[0]);
    expect(findFavourite(list, { ...milk, code: '2' })).toBeNull();
    expect(findFavourite(list, { chain: null, code: null, name: 'x' })).toBeNull();
    const old: Favourite = { key: 'k', productId: 'p1', name: 'Γάλα', chain: 'ab' };
    expect(findFavourite([old], milk)).toBe(old);
    expect(findFavourite([{ ...old, productId: null }], { ...milk, productId: null })).toBeNull();
  });

  it('on a card that stands on an offer keeps the item of that offer', () => {
    const card = { chain: null, code: null, offerId: 'o2', name: 'x', also: [{ chain: 'ab', code: '1', offerId: null }, { chain: 'lidl', code: '7', offerId: 'o2' }] };
    expect(asFavourite(card, 1)).toMatchObject({ key: 'lidl#7', chain: 'lidl', code: '7' });
    expect(asFavourite({ ...card, also: [] }, 1)).toMatchObject({ key: 'offer:o2', code: null, offerId: 'o2' });
  });
});

describe('one list of hearts and bells', () => {
  it('shows each product once, the newest first, a bell of before without a line on the phone too', () => {
    const list = keptItems([asFavourite(milk, Date.parse('2027-01-02')), { key: 'old', productId: null, name: 'Παλιό', chain: null }], [watch('ab', '1', '2026-12-01'), watch('lidl', '7', '2026-12-20')]);
    expect(list.map((k) => [k.key, Boolean(k.favourite), Boolean(k.watch)])).toEqual([['ab#1', true, true], ['lidl#7', false, true], ['old', true, false]]);
  });
});

describe('the price of today in the list', () => {
  const own = { chain: 'ab', price: 2, live: true, elsewhere: [{ chain: 'lidl', price: 1.5, kind: 'offer' as const, offerId: 'o' }, { chain: 'bazaar', price: 1.7, kind: 'shelf' as const }] };
  it('is the cheapest we know, and «offer» only when the server says so', () => {
    expect(bestNow(own)).toEqual({ chain: 'lidl', price: 1.5, kind: 'offer', offerId: 'o' });
    expect(bestNow({ ...own, price: 1 })).toEqual({ chain: 'ab', price: 1, kind: null, offerId: null });
  });
  it('is not the price of an offer that ended, nor made up', () => {
    expect(bestNow({ ...own, price: 1, live: false })?.chain).toBe('lidl');
    expect(bestNow({ ...own, live: false, elsewhere: [] })).toBeNull();
    expect(bestNow(undefined)).toBeNull();
  });
});
