import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@sentry/nextjs', () => ({
  withServerActionInstrumentation: (_name: string, _options: unknown, run: () => unknown) => run(),
  captureException: (e: unknown) => { throw e; },
}));
vi.mock('next/cache', () => ({ unstable_cache: (f: unknown) => f }));
vi.mock('@/actions/get-deal-counts', () => ({ getDealCounts: vi.fn() }));
vi.mock('@/lib/list-prices', () => ({ loadItemPrices: async () => ({}) }));
vi.mock('@/lib/feed-freshness', async (original) => ({ ...(await original<object>()), loadFreshShelfChains: async () => new Map() }));

const recall = vi.hoisted(() => vi.fn());
vi.mock('@/lib/catalog-search', async (original) => ({ ...(await original<object>()), recallCatalogSearch: recall }));

type Row = { id: string; name: string; updatedAt: Date; discounts: { hotScore: number }[] };
const db = vi.hoisted(() => ({ rows: [] as unknown[], reads: 0 }));
vi.mock('@/lib/prisma', () => ({
  default: {
    product: {
      count: async () => db.rows.length,
      // As the database: in the order asked for, and in any order when none is.
      findMany: async ({ orderBy, skip = 0, take = Infinity }: { orderBy?: unknown; skip?: number; take?: number }) => {
        db.reads++;
        const rows = [...(db.rows as Row[])];
        if (!orderBy) return db.reads % 2 ? rows : rows.reverse();
        rows.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || (a.id < b.id ? -1 : 1));
        return rows.slice(skip, skip + take);
      },
    },
    chainProductMapping: { findMany: async () => [] },
    priceSnapshot: { findMany: async () => [] },
  },
}));

import { getCatalogProducts } from './get-catalog-products';

const id = (i: number) => `p${String(i).padStart(3, '0')}`;
const row = (i: number, over: object = {}) => ({
  id: id(i), name: 'Γάλα Φρέσκο 1lt', brand: null, unitInfo: null, imageUrl: null, supermarket: null, browseCat: null, browseSub: null,
  updatedAt: new Date('2026-12-24T03:00:00Z'), discounts: [], ...over,
});
const pages = async (input: object, n: number) => {
  const out: string[] = [];
  for (let k = 0; k < n; k++) out.push(...(await getCatalogProducts({ ...input, limit: 24, offset: k * 24 })).products.map((p) => p.id));
  return out;
};

beforeEach(() => { db.reads = 0; recall.mockReset(); });

describe('paging', () => {
  it('offers: the second page shows other products, also when they are hotter', async () => {
    db.rows = Array.from({ length: 60 }, (_, i) => row(i, {
      updatedAt: new Date(Date.UTC(2026, 11, 24) - i * 60_000), discounts: [{ category: 'Κάβα', hotScore: i }],
    }));
    const seen = await pages({ mode: 'offers' }, 3);
    expect(new Set(seen).size).toBe(60);
    expect(seen[0]).toBe(id(23)); // the hottest of its page first
  });

  it('search: equal matches keep their place, and every page ranks the same candidates', async () => {
    db.rows = Array.from({ length: 60 }, (_, i) => row(i));
    recall.mockImplementation(async (q: string) => ({ ids: (db.rows as Row[]).map((r) => r.id), queries: [q] }));
    expect(new Set(await pages({ search: 'γάλα' }, 3)).size).toBe(60);
    await getCatalogProducts({ search: 'γάλα', offset: 480 });
    expect(new Set(recall.mock.calls.map(([, o]) => o.candidateLimit)).size).toBe(1);
  });

  it('one letter reads nothing', async () => {
    expect(await getCatalogProducts({ search: 'γ' })).toEqual({ products: [], total: 0 });
    expect(recall).not.toHaveBeenCalled();
    expect(db.reads).toBe(0);
  });
});
