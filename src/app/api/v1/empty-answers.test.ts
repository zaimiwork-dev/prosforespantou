import { beforeEach, describe, expect, it, vi } from 'vitest';

// The actions answer a failed read with an empty list or zero counts. What the
// routes do with it: never a copy at the edge that every phone gets for minutes.
const none = { bySupermarket: {}, byCategory: {}, byCategoryChain: {}, total: 0 };
const now = vi.hoisted(() => ({ rows: [] as object[], total: 0 }));
vi.mock('@sentry/nextjs', () => ({ captureException: () => {} }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: () => true }));
vi.mock('@/actions/get-deal-counts', () => ({ getDealCounts: async () => ({ ...none, total: now.total }) }));
vi.mock('@/actions/get-feed', () => ({ getPopular: async () => now.rows }));
vi.mock('@/actions/get-active-deals', () => ({
  getWeeklyEssentials: async () => now.rows, getTopDeals: async () => now.rows, getEndingSoonDeals: async () => now.rows,
}));

import { GET as essentials } from './essentials/route';
import { GET as home } from './home/route';
import { GET as meta } from './meta/route';
import { GET as popular } from './popular/route';

const ask = (query = '') => new Request(`https://example.test/api${query}`);
const kept = (r: Response) => r.headers.get('cache-control') !== 'no-store';
const offer = { id: 'o1', supermarket: 'ab', productName: 'Ρύζι 500gr', category: 'Είδη Παντοπωλείου', discountedPrice: 1.99, validFrom: new Date(), validUntil: new Date(), updatedAt: new Date() };

beforeEach(() => { now.rows = []; now.total = 0; });

describe('app API: an empty answer is not kept', () => {
  it('no offers in any store is a failure, so the phone keeps what it has', async () => {
    for (const r of [await popular(ask()), await essentials(ask()), await home(ask())]) {
      expect(r.status).toBe(500);
      expect(kept(r)).toBe(false);
    }
  });

  it('no offers in the chosen stores can be true, but is asked again', async () => {
    for (const route of [popular, essentials]) {
      const r = await route(ask('?chains=marketin&only=1'));
      expect([r.status, await r.json(), kept(r)]).toEqual([200, { deals: [] }, false]);
    }
  });

  it('the stores are answered also without counts, and not kept', async () => {
    const r = await meta(ask());
    expect(r.status).toBe(200);
    expect((await r.json()).chains.length).toBeGreaterThan(5);
    expect(kept(r)).toBe(false);
  });

  it('a normal answer is kept as before', async () => {
    now.rows = [offer];
    now.total = 1;
    for (const r of [await popular(ask()), await essentials(ask()), await home(ask()), await meta(ask())]) expect([r.status, kept(r)]).toEqual([200, true]);
  });
});
