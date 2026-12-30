import { describe, expect, it, vi } from 'vitest';
import { claimOffers, readingsOf, type ClaimedOffer } from './claim-offers';

const at = (day: number) => new Date(`2026-12-${day}T05:00:00Z`);
const offer = (o: Partial<ClaimedOffer>): ClaimedOffer => ({
  price: 2.5, offerType: 'mono', originalPrice: null, chainItemcode: '159395', isActive: true, updatedAt: at(23), ...o,
});

describe('readingsOf', () => {
  it('keeps live offers at a price anyone pays', () => {
    const ended = offer({ isActive: false });
    const points = offer({ offerType: 'points', chainItemcode: '2' });
    const member = offer({ offerType: 'member', chainItemcode: '3' });
    const plain = offer({ chainItemcode: '4' });
    const old = offer({ offerType: null, chainItemcode: '5' });
    expect(readingsOf([ended, points, member, plain, old])).toEqual([plain, old]);
  });

  it('reads an item once: site and leaflet show the same price list', () => {
    const site = offer({ price: 2.5, updatedAt: at(22) });
    const leaflet = offer({ price: 2.4, updatedAt: at(23) });
    expect(readingsOf([site, leaflet])).toEqual([leaflet]);
    expect(readingsOf([leaflet, site])).toEqual([leaflet]);
  });
});

function fakeDb(offers: ClaimedOffer[], last: { price: number; kind?: string } | null) {
  return {
    $queryRaw: vi.fn(async () => offers),
    matchCache: { upsert: vi.fn(async () => ({})) },
    priceSnapshot: { findFirst: vi.fn(async () => last), create: vi.fn(async () => ({})) },
  };
}
const claim = { chain: 'mymarket', rawName: 'Klinex WC Block 50gr', productId: 'p1', source: 'llm' as const };

describe('claimOffers', () => {
  it('records the offer as the store has it: kind, item code, when it was seen', async () => {
    const db = fakeDb([offer({ price: 1.58, offerType: 'strikethrough', originalPrice: 2.4 })], null);
    expect(await claimOffers(db as never, claim)).toBe(1);
    expect(db.priceSnapshot.create).toHaveBeenCalledExactlyOnceWith({
      data: { productId: 'p1', supermarket: 'mymarket', price: 1.58, isDiscounted: true, kind: 'strikethrough', chainItemcode: '159395', lastSeenAt: at(23) },
    });
  });

  it('writes no second reading of the same price', async () => {
    const db = fakeDb([offer({ price: 1.58 })], { price: 1.58 });
    await claimOffers(db as never, claim);
    expect(db.priceSnapshot.create).not.toHaveBeenCalled();
  });

  it('an old price without a name is no reading of this offer', async () => {
    const db = fakeDb([offer({ price: 1.58 })], { price: 1.58, kind: 'seen' });
    await claimOffers(db as never, claim);
    expect(db.priceSnapshot.create).toHaveBeenCalledOnce();
  });

  it('an item the store no longer has: the name is remembered, no price is written', async () => {
    const db = fakeDb([], null);
    expect(await claimOffers(db as never, { ...claim, source: 'owner' })).toBe(0);
    expect(db.matchCache.upsert).toHaveBeenCalledOnce();
    expect(db.priceSnapshot.create).not.toHaveBeenCalled();
  });
});
