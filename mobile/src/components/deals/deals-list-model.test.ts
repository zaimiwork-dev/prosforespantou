import { describe, expect, it } from 'vitest';
import type { DealCard, DealsResponse } from '@/lib/api';
import {
  NO_LIST,
  readAgain,
  requestKey,
  requestOf,
  statusOf,
  withFailure,
  withFirstPage,
  withNextPage,
  withRenewal,
  withoutFailure,
} from './deals-list-model';

const card = (id: string, over: Partial<DealCard> = {}): DealCard =>
  ({ id, productId: null, chain: 'ab', name: `Προϊόν ${id}`, title: `Προϊόν ${id}`, category: 'Κάβα', price: 1, ...over }) as DealCard;
const page = (deals: DealCard[], nextOffset: number | null, total = 100): DealsResponse => ({ deals, total, nextOffset });
const ids = (deals: DealCard[]) => deals.map((d) => d.id);

const LIDL = requestKey(['lidl'], [], 'hot', null);
const ALL = requestKey([], [], 'hot', null);

describe('requestKey / requestOf', () => {
  it('goes to text and back', () => {
    const key = requestKey(['ab', 'lidl'], ['Κάβα'], 'price_asc', { cat: 'dairy', sub: 'milk', leaf: 'fresh' });
    expect(requestOf(key)).toEqual({ chain: ['ab', 'lidl'], categories: ['Κάβα'], sort: 'price_asc', place: { cat: 'dairy', sub: 'milk', leaf: 'fresh' } });
    expect(requestOf(requestKey(['ab'], [], 'hot', { cat: 'dairy' })).place).toEqual({ cat: 'dairy' });
    expect(requestOf(ALL)).toEqual({ chain: undefined, categories: undefined, sort: 'hot', place: undefined });
  });

  // A shopper whose only store is Lidl opened Προσφορές («Τα καταστήματά μου»),
  // then tapped Lidl on Αρχική: other filters, the same question.
  it('«my stores» with one store and that store picked are the same request, already answered', () => {
    const list = withFirstPage(LIDL, page([card('1')], null), 'hot', 0);
    expect(statusOf(list, requestKey(['lidl'], [], 'hot', null))).toBe('ready');
  });
});

describe('statusOf', () => {
  it('loads until this request is answered or fails', () => {
    expect(statusOf(NO_LIST, ALL)).toBe('loading');
    const list = withFirstPage(ALL, page([], null), 'hot', 0);
    expect(statusOf(list, ALL)).toBe('ready');
    expect(statusOf(list, LIDL)).toBe('loading');
    expect(statusOf({ ...list, failedKey: LIDL }, LIDL)).toBe('error');
  });

  it('a failed first page is an error for that request only, until it is asked again', () => {
    const list = withFailure(withFirstPage(ALL, page([card('1')], 24, 100), 'hot', 0), ALL);
    expect(statusOf(list, ALL)).toBe('error');
    expect(list.deals).toEqual([]);
    expect(list.nextOffset).toBeNull();
    expect(list.total).toBe(100); // the header keeps its number, as it does while loading
    expect(statusOf(list, LIDL)).toBe('loading');
    expect(statusOf(withoutFailure(list), ALL)).toBe('loading');
  });
});

describe('withNextPage', () => {
  // Eight wines, then other departments: taking turns over everything would
  // move most of the first page when the second comes.
  const first = [...Array.from({ length: 8 }, (_, i) => card(`w${i}`)), card('c0', { category: 'Τυριά' }), card('c1', { category: 'Τυριά' })];
  const second = [card('m0', { category: 'Κρέας' }), card('c2', { category: 'Τυριά' }), card('b0', { category: 'Αρτοποιία' }), card('w8')];

  it('never moves a card that is already on screen', () => {
    const one = withFirstPage(ALL, page(first, 10), 'hot', 0);
    const two = withNextPage(one, ALL, 10, page(second, 14), 'hot');
    expect(ids(two.deals).slice(0, 10)).toEqual(ids(one.deals));
    expect(ids(two.deals).slice(10).sort()).toEqual(['b0', 'c2', 'm0', 'w8']);
    expect(two.nextOffset).toBe(14);
  });

  it('keeps the same card objects, so a loaded card is not drawn again', () => {
    const one = withFirstPage(ALL, page(first, 10), 'hot', 0);
    expect(one.deals.every((d) => first.includes(d))).toBe(true);
    const two = withNextPage(one, ALL, 10, page(second, 14), 'hot');
    expect(two.deals.slice(0, 10).every((d, i) => d === one.deals[i])).toBe(true);
  });

  it('a cheaper row of a card already shown takes its place', () => {
    const one = withFirstPage(ALL, page([card('web', { productId: 'p', name: 'Φέτα 400g', price: 5 }), card('x')], 2), 'price_asc', 0);
    const two = withNextPage(one, ALL, 2, page([card('leaflet', { productId: 'p', name: 'Φέτα 400g', price: 4 })], null), 'price_asc');
    expect(ids(two.deals)).toEqual(['leaflet', 'x']);
  });

  it('an offer that comes on two pages is shown once', () => {
    const one = withFirstPage(ALL, page([card('1'), card('2')], 2), 'hot', 0);
    const two = withNextPage(one, ALL, 2, page([card('2'), card('3')], null), 'hot');
    expect(ids(two.deals)).toEqual(['1', '2', '3']);
  });

  // Ten pages in, pulled down, flung to the end before the answer came: the old
  // page 11 landed under the new page 1 and pages 2–10 were skipped for good.
  it('drops a page the list no longer waits for', () => {
    const fresh = withFirstPage(ALL, page([card('1')], 24), 'hot', 0);
    expect(withNextPage(fresh, ALL, 240, page([card('999')], 264), 'hot')).toBe(fresh);
    expect(withNextPage(fresh, LIDL, 24, page([card('999')], 48), 'hot')).toBe(fresh);
  });
});

// A server with `total` offers, two of three in Κάβα, answering as /api/v1/deals does.
const DEPTS = ['Κάβα', 'Κάβα', 'Τυριά'];
const server = (total: number, tag = '') => async (offset: number, limit: number): Promise<DealsResponse> => {
  const deals = Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, i) => card(`${tag}${offset + i}`, { category: DEPTS[(offset + i) % 3] }));
  return page(deals, offset + deals.length < total ? offset + deals.length : null, total);
};
async function scrolled(pages: number, total: number) {
  let list = withFirstPage(ALL, await server(total)(0, 24), 'hot', 0);
  for (let i = 1; i < pages; i++) list = withNextPage(list, ALL, i * 24, await server(total)(i * 24, 24), 'hot');
  return list;
}

describe('a list read again', () => {
  it('is as long as before, and what did not change stays where it was', async () => {
    const list = await scrolled(5, 300);
    const again = withRenewal(list, ALL, await readAgain(server(300), () => 120), 'hot', 9);
    expect(ids(again.deals)).toEqual(ids(list.deals));
    expect(again).toMatchObject({ nextOffset: 120, total: 300, loadedAt: 9, stale: false });
  });

  it('holds the new offers and none of the old', async () => {
    const list = { ...(await scrolled(2, 300)), stale: true };
    const again = withRenewal(list, ALL, await readAgain(server(30, 'new'), () => 48), 'hot', 9);
    expect(again.deals).toHaveLength(30);
    expect(again.deals.every((d) => d.id.startsWith('new'))).toBe(true);
    expect(again).toMatchObject({ nextOffset: null, total: 30, stale: false });
  });

  it('covers a page that loaded meanwhile, in requests the server accepts', async () => {
    let reached = 48;
    const asked: number[][] = [];
    const res = await readAgain((offset, limit) => {
      asked.push([offset, limit]);
      if (asked.length === 1) reached = 72;
      return server(300)(offset, limit);
    }, () => reached);
    expect(asked).toEqual([[0, 48], [48, 24]]);
    expect(res).toMatchObject({ nextOffset: 72 });
    expect(res.deals).toHaveLength(72);
  });

  it('fails as a whole, and never loops on an answer that does not move on', async () => {
    await expect(readAgain((offset) => (offset ? Promise.reject(new Error('net')) : server(300)(0, 48)), () => 96)).rejects.toThrow('net');
    const res = await readAgain(async () => page([card('1')], 0), () => 96);
    expect(res.deals).toHaveLength(1);
  });

  it('changes nothing when another list is on screen by now', async () => {
    const list = await scrolled(1, 300);
    expect(withRenewal(list, LIDL, await server(300)(0, 24), 'hot', 9)).toBe(list);
  });
});
