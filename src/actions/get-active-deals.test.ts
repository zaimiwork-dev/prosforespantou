import { beforeEach, describe, expect, it, vi } from 'vitest';

// Next's cache, as the lists need it: one entry per key, kept as text.
const cache = vi.hoisted(() => new Map<string, string>());
vi.mock('next/cache', () => ({
  unstable_cache: (build: (...a: unknown[]) => Promise<unknown>, parts: string[]) => async (...args: unknown[]) => {
    const key = JSON.stringify([parts, args]);
    if (!cache.has(key)) cache.set(key, JSON.stringify(await build(...args)));
    return JSON.parse(cache.get(key)!);
  },
}));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@sentry/nextjs', () => ({
  withServerActionInstrumentation: (_name: string, _options: unknown, run: () => unknown) => run(),
  captureException: (e: unknown) => { throw e; },
}));

type Ask = { where: Record<string, unknown>; orderBy?: object[]; take?: number; skip?: number; select?: Record<string, unknown>; include?: unknown };
const db = vi.hoisted(() => ({ asked: [] as Ask[] }));
const offer = (i: number) => ({ id: `offer-${i}`, supermarket: 'ab', productName: `Ρύζι ${i} 500gr`, category: 'Είδη Παντοπωλείου', discountedPrice: 1 + i, product: null });
vi.mock('@/lib/prisma', () => ({
  default: {
    discount: {
      findMany: async (ask: Ask) => {
        db.asked.push(ask);
        return Array.from({ length: Math.min(ask.take ?? 90, 90) }, (_, i) => offer(i + (ask.skip ?? 0)));
      },
      count: async () => 90,
    },
  },
}));

import { LIST_COLUMNS } from '@/lib/api/deal-card';
import { forgetCopies } from '@/lib/shared-list';
import { getActiveDeals, getPersonalPool } from './get-active-deals';
import { browseSupermarketDeals } from './browse-supermarket-deals';
import { getBlendedDeals } from './get-blended-deals';
import { getOfferTree } from './get-offer-tree';

beforeEach(() => { cache.clear(); forgetCopies(); db.asked.length = 0; });

describe('the offers list', () => {
  it('the plain list is read once, whatever the page size', async () => {
    const pages = [await getActiveDeals(24), await getActiveDeals(20), await getActiveDeals(24, 24)];
    expect(pages.map((p) => [p.deals.length, p.deals[0].id, p.total])).toEqual([[24, 'offer-0', 90], [20, 'offer-0', 90], [24, 'offer-24', 90]]);
    expect(db.asked).toHaveLength(1);
    // Past what the shared list holds, the page comes from the database.
    expect((await getActiveDeals(24, 48)).deals[0].id).toBe('offer-48');
    expect(db.asked).toHaveLength(2);
  });

  it('a page has a ceiling, also when the browser asks for everything', async () => {
    await getActiveDeals(1_000_000, -5, 'lidl');
    expect(db.asked[0]).toMatchObject({ take: 60, skip: 0 });
    await getActiveDeals('all' as never, NaN, 'lidl');
    expect(db.asked[1]).toMatchObject({ take: 1, skip: 0 });
  });

  it('an unknown store has no offers: it is not «every store»', async () => {
    expect(await getActiveDeals(24, 0, 'nostore')).toEqual({ deals: [], total: 0 });
    expect(await getActiveDeals(24, 0, 'all', 'all', 'unit_asc', ['nostore'])).toEqual({ deals: [], total: 0 });
    expect(await getPersonalPool([], ['nostore'])).toEqual({ deals: [], total: 0 });
    expect(db.asked).toHaveLength(0);
    expect(cache.size).toBe(0);
  });

  it('an invented department, place or page writes nothing to the cache', async () => {
    for (const made of ['x1', 'x2', '__proto__']) {
      expect(await getActiveDeals(24, 0, 'all', made)).toEqual({ deals: [], total: 0 });
      expect((await getPersonalPool([made], ['ab'])).deals).toEqual([]);
      await getBlendedDeals({ stores: ['ab'], category: made }).catch(() => null);
    }
    expect(cache.size).toBe(0);
    await getBlendedDeals({ stores: ['ab'] });
    const first = cache.size;
    for (const offset of [24, 48, 72, 9_999]) await getBlendedDeals({ stores: ['ab'], offset });
    expect(cache.size).toBe(first);
    for (const broken of [5, null, 'ab', {}]) await getPersonalPool(broken as never, broken as never);
  });

  it('the pool of one person is one entry, however many rows are asked', async () => {
    const sizes = [];
    for (const limit of [5, 10, 48, 60]) sizes.push((await getPersonalPool([], ['ab'], limit)).deals.length);
    expect(sizes).toEqual([5, 10, 48, 60]);
    expect(cache.size).toBe(1);
  });

  it('a store is read once for its categories, and each page reads only its own cards', async () => {
    const ask = { supermarket: 'ab', topKey: 'food', groupKey: 'pantry' };
    const first = await browseSupermarketDeals(ask);
    expect([first.deals.length, first.total, first.next]).toEqual([48, 90, 48]);
    await browseSupermarketDeals({ ...ask, offset: 48 });
    await browseSupermarketDeals({ ...ask, groupKey: 'toString' });
    await browseSupermarketDeals({ ...ask, groupKey: 'invented' });
    expect(db.asked).toHaveLength(3);
    expect(db.asked[1].where.id).toEqual({ in: Array.from({ length: 48 }, (_, i) => `offer-${i}`) });
    expect([...cache.keys()].filter((key) => key.includes('store-shelves'))).toHaveLength(1);
  });

  it('the same stores in another order, or with an invented one, share the «ανά κιλό» order', async () => {
    await getActiveDeals(24, 0, 'all', 'all', 'unit_asc', ['lidl', 'ab']);
    await getActiveDeals(24, 0, 'all', 'all', 'unit_asc', ['ab', 'nostore', 'lidl', 'ab']);
    expect(cache.size).toBe(1);
    expect(db.asked[0].where).toMatchObject({ supermarket: { in: ['ab', 'lidl'] } });
  });

  it('the blend keeps the two streams apart', async () => {
    await getBlendedDeals({ stores: ['lidl', 'ab', 'nostore'] });
    expect(db.asked.map((a) => a.where.supermarket)).toEqual([{ in: ['ab', 'lidl'] }, { notIn: ['ab', 'lidl'] }]);
  });

  it('every list has one order, so that no offer comes on two pages', async () => {
    for (const sort of ['hot', 'expiring', 'discount', 'newest', 'price_asc', 'price_desc'] as const) await getActiveDeals(24, 0, 'ab', 'all', sort);
    await browseSupermarketDeals({ supermarket: 'ab', topKey: 'food', groupKey: 'all' });
    expect(db.asked.length).toBeGreaterThanOrEqual(7);
    for (const ask of db.asked.slice(0, 7)) expect(ask.orderBy!.at(-1)).toEqual({ id: 'asc' });
  });

  it('the tree of an unknown store is empty, not the tree of every store', async () => {
    expect(await getOfferTree({ chains: ['nostore'] })).toEqual([]);
  });

  it('reads the columns of a card, not the whole offer, store and leaflet', async () => {
    await getActiveDeals(24);
    await getActiveDeals(24, 0, 'ab');
    await getPersonalPool([], ['ab']);
    await getBlendedDeals({ stores: ['ab'] });
    for (const ask of db.asked) expect(ask).toMatchObject({ select: LIST_COLUMNS });
    // What the website reads besides the card (offer sheet, «Για σένα», sorting).
    expect(LIST_COLUMNS).toMatchObject({ createdAt: true, hotScore: true, updatedAt: true, product: { select: { description: true, unitInfo: true } } });
  });
});
