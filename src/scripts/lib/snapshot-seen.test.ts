import { describe, it, expect } from 'vitest';
import * as S from './snapshot-seen.mjs';

const r = (id: string, productId: string, chainItemcode: string | null, price: number, day: number) =>
  ({ id, productId, chainItemcode, price, recordedAt: new Date(2026, 10, day) });

const retry = (_label: string, fn: () => unknown) => fn();

describe('snapshotLookupWhere', () => {
  it('adds the SKU only when known', () => {
    expect(S.snapshotLookupWhere('p', 'masoutis', '123')).toEqual({ productId: 'p', supermarket: 'masoutis', chainItemcode: '123' });
    expect(S.snapshotLookupWhere('p', 'masoutis', null)).toEqual({ productId: 'p', supermarket: 'masoutis' });
    expect(S.snapshotLookupWhere('p', 'masoutis', 123)).toMatchObject({ chainItemcode: '123' });
  });
});

describe('fetchLatestRows', () => {
  it('asks for each product once, 1,000 at a time, and for one kind when told', async () => {
    const asked: unknown[][] = [];
    const prisma = { $queryRawUnsafe: async (_sql: string, ...args: unknown[]) => { asked.push(args); return [{ id: asked.length }]; } };
    const ids = Array.from({ length: 1500 }, (_, i) => `p${i}`);
    const go = (_label: string, fn: () => unknown) => fn();
    expect(await S.fetchLatestRows(prisma, 'ab', [...ids, 'p0'], go, 'x', { kind: 'normal' })).toEqual([{ id: 1 }, { id: 2 }]);
    expect(asked.map(([chain, chunk, kind]) => [chain, (chunk as string[]).length, kind])).toEqual([['ab', 1000, 'normal'], ['ab', 500, 'normal']]);
    await S.fetchLatestRows(prisma, 'ab', ['p1'], go, 'x');
    expect(asked[2]).toEqual(['ab', ['p1'], null]);
  });
});

describe('latestRowFor', () => {
  const rows = [r('a', 'p', 'A', 1, 5), r('b', 'p', 'B', 2, 6), r('n', 'p', null, 3, 1), r('o', 'q', 'A', 9, 1)];
  it('own SKU first', () => expect(S.latestRowFor(rows, 'p', 'A').id).toBe('a'));
  it('falls back to the legacy itemcode-less row', () => expect(S.latestRowFor(rows, 'p', 'C').id).toBe('n'));
  it('no itemcode: newest row of the product, any SKU', () => expect(S.latestRowFor(rows, 'p', null).id).toBe('b'));
  it('unknown product', () => expect(S.latestRowFor(rows, 'zzz', 'A')).toBeNull());
});

describe('pickSnapshotIdsToBump', () => {
  const latest = [r('a', 'p', 'A', 1, 5), r('b', 'p', 'B', 2, 6), r('n', 'q', null, 3, 1)];
  it('bumps only snapshots that still carry the seen price, once each', () => {
    const ids = S.pickSnapshotIdsToBump([
      { productId: 'p', chainItemcode: 'A', price: 1 },
      { productId: 'p', chainItemcode: 'A', price: 1 },
      { productId: 'p', chainItemcode: 'B', price: 9 }, // snapshot says 2: not this price
      { productId: 'q', chainItemcode: 'Z', price: 3 }, // legacy fallback
      { productId: 'x', chainItemcode: 'A', price: 1 }, // no snapshot
      { productId: 'p', chainItemcode: 'A', price: 7, snapshotId: 'direct' },
    ], latest);
    expect([...ids].sort()).toEqual(['a', 'direct', 'n']);
  });
});

describe('planNormalSnapshots', () => {
  const at = new Date('2026-11-13T00:00:00Z');
  const latest = [r('a', 'p', 'A', 1.5, 5), r('b', 'p', 'B', 2, 6)];
  it('splits changed / unchanged per SKU and stamps new rows', () => {
    const { toWrite, seenUnchanged } = S.planNormalSnapshots([
      { productId: 'p', chainItemcode: 'A', price: 1.5 }, // unchanged
      { productId: 'p', chainItemcode: 'B', price: 2.1 }, // moved
      { productId: 'n', chainItemcode: 'N', price: 4 }, // new
    ], latest, 'masoutis', at);
    expect(seenUnchanged).toHaveLength(1);
    expect(toWrite).toEqual([
      { productId: 'p', supermarket: 'masoutis', price: 2.1, isDiscounted: false, kind: 'normal', chainItemcode: 'B', recordedAt: at, lastSeenAt: at },
      { productId: 'n', supermarket: 'masoutis', price: 4, isDiscounted: false, kind: 'normal', chainItemcode: 'N', recordedAt: at, lastSeenAt: at },
    ]);
  });
});

describe('bumpLastSeen', () => {
  it('uses one updateMany per 1000 ids', async () => {
    const calls: any[] = [];
    const prisma = { priceSnapshot: { updateMany: async (a: any) => { calls.push(a); return { count: a.where.id.in.length }; } } };
    const ids = Array.from({ length: 2300 }, (_, i) => `id${i}`);
    const at = new Date();
    const n = await S.bumpLastSeen(prisma, ids, at, retry);
    expect(n).toBe(2300);
    expect(calls.map((c) => c.where.id.in.length)).toEqual([1000, 1000, 300]);
    expect(calls[0].data).toEqual({ lastSeenAt: at });
  });
  it('does nothing for no ids', async () => {
    const prisma = { priceSnapshot: { updateMany: async () => { throw new Error('no'); } } };
    expect(await S.bumpLastSeen(prisma, [], new Date(), retry)).toBe(0);
  });
});

describe('offerReappeared', () => {
  it('an ended offer listed again is a new offer period', () => {
    expect(S.offerReappeared({ isActive: false })).toBe(true);
  });
  it('a running offer, or a first sighting, is not', () => {
    expect(S.offerReappeared({ isActive: true })).toBe(false);
    expect(S.offerReappeared(null)).toBe(false);
  });
});

// LACTA Gioconda at Market In: 2,45 € until the leaflet of 10 December, 1,55 € in it.
describe('regularPriceBefore', () => {
  const at = (price: number, recordedAt: string, lastSeenAt: string | null = null) => ({ price, recordedAt, lastSeenAt });
  it('the price before the one an item has now, and until when it was read', () => {
    // Coca-Cola 6x330ml at Bazaar: 5,40 € since June, then the offer read as a regular price.
    expect(S.regularPriceBefore([at(4.3, '2026-12-14'), at(5.4, '2026-06-18', '2026-12-13')], 4.3)).toEqual({ price: 5.4, until: '2026-12-14' });
    // Offers are no longer written as regular prices: the last reading of the old one tells.
    expect(S.regularPriceBefore([at(5.4, '2026-06-18', '2026-12-13')], 4.3)).toEqual({ price: 5.4, until: '2026-12-13' });
    expect(S.regularPriceBefore([at(5.4, '2026-06-18')], 4.3)).toEqual({ price: 5.4, until: '2026-06-18' });
  });
  it('nothing when it never had another', () => {
    expect(S.regularPriceBefore([at(1.31, '2026-06-18')], 1.31)).toBeNull();
    expect(S.regularPriceBefore([], 1.31)).toBeNull();
  });
});

describe('an offer\'s price is not the regular price', () => {
  const now = new Date('2026-12-11T05:00:00Z');
  const reading = (price: number, at: string, kind = 'normal') => ({ kind, price, recordedAt: at });
  const thisMorning = reading(1.55, '2026-12-10T08:00:00Z');

  it('a new offer takes over what the catalogue read a few hours earlier', () => {
    expect(S.isOffersOwnReading(thisMorning, reading(2.45, '2026-11-20'), 1.55, now)).toBe(true);
    expect(S.isOffersOwnReading(thisMorning, null, 1.55, now)).toBe(true); // came into the shop with the offer
    expect(S.isOffersOwnReading(thisMorning, reading(1.2, '2026-11-20'), 1.55, now)).toBe(false); // dearer than before
    expect(S.isOffersOwnReading(reading(1.55, '2026-11-20'), reading(2.45, '2026-10-01'), 1.55, now)).toBe(false); // the price of weeks
    expect(S.isOffersOwnReading(thisMorning, reading(2.45, '2026-11-20'), 1.49, now)).toBe(false);
    expect(S.isOffersOwnReading(reading(1.55, '2026-12-10', 'mono'), null, 1.55, now)).toBe(false);
    // An offer our readings prove owns its price for as long as it can be one.
    expect(S.isOffersOwnReading(reading(1.55, '2026-11-20'), reading(2.45, '2026-10-01'), 1.55, now, 60)).toBe(true);
  });

  it('while the offer runs the catalogue neither writes nor confirms it as regular', () => {
    const offer = { productId: 'p', chainItemcode: 'A', discountedPrice: 1.55, offerType: 'mono', description: 'Το κιλό' };
    const rows = [r('a', 'p', 'A', 2.45, 5)];
    const plan = (price: number, latest: typeof rows, ...offers: object[]) => {
      const { toWrite, seenUnchanged, onOffer } = S.planNormalSnapshots([{ productId: 'p', chainItemcode: 'A', price }], latest, 'marketin', now, S.offerPricesOf(offers));
      return [toWrite.length, seenUnchanged.length, onOffer.length];
    };
    expect(plan(1.55, rows, offer)).toEqual([0, 0, 1]);
    expect(plan(1.55, [], offer)).toEqual([0, 0, 1]);
    expect(plan(2.45, rows, offer)).toEqual([0, 1, 0]); // the regular price itself (ΑΒ prints it beside the offer)
    expect(plan(1.99, rows, offer)).toEqual([1, 0, 0]);
    // One piece of a «1+1», or a price with card points, IS the regular price.
    expect(plan(1.55, rows, { ...offer, description: '1+1 Δώρο' })).toEqual([1, 0, 0]);
    expect(plan(1.55, rows, { ...offer, offerType: 'points' })).toEqual([1, 0, 0]);
    expect(plan(1.55, rows, { ...offer, chainItemcode: 'B' })).toEqual([1, 0, 0]); // another item of the same product
  });
});
