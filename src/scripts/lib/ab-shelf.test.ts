import { describe, expect, it } from 'vitest';
import { dearerBefore, shelfLabel, shelfOffers } from './ab-shelf.mjs';

const now = new Date('2026-12-31T04:45:00Z');
const at = (day: string) => new Date(`${day}T04:45:00Z`);
/** Newest first, as fetchRegularReadings gives them; the newest was seen again this morning. */
const readings = (...r: [number, string][]) => r.map(([price, day], i) => ({ price, recordedAt: at(day), lastSeenAt: i ? at(day) : now }));
const MONO = { promotionType: 'Shrinked Pack', title: 'Μόνο' };
const product = (code: number, price: number, promos: unknown[] = [MONO]) => ({ code, name: 'x', price: { value: price }, potentialPromotions: promos });

describe('ΑΒ: what is on offer without being on its list of promotions', () => {
  it('knows the label from its other promotions', () => {
    expect(shelfLabel(product(1, 1))).toBe(MONO);
    expect(shelfLabel(product(1, 1, [{ promotionType: 'Shrinked Pack', description: ' ΜΟΝΟ' }]))).not.toBeNull();
    expect(shelfLabel(product(1, 1, [{ ...MONO, toDisplay: false }]))).toBeNull();
    expect(shelfLabel(product(1, 1, [{ promotionType: 'Shrinked Pack', title: 'Νέα συσκευασία' }, { promotionType: 'X Plus points for Y articles', title: 'Μόνο' }]))).toBeNull();
    expect(shelfLabel({ code: 1 })).toBeNull();
  });

  it('it cost clearly more within the last month (readings of 12-31)', () => {
    // Nivea spray: 3,18 € with every second leaflet, 6,37 € between them.
    expect(dearerBefore(readings([3.18, '2026-12-18'], [6.37, '2026-12-14'], [3.18, '2026-12-03'], [6.37, '2026-11-15']), 3.18, now)).toBe(6.37);
    // Coffee that fell twice: the price before both.
    expect(dearerBefore(readings([5.67, '2026-12-18'], [7.56, '2026-12-08'], [8.05, '2026-11-22']), 5.67, now)).toBe(8.05);
    // The offer began this morning: the catalogue has only read the regular price.
    expect(dearerBefore(readings([1.49, '2026-11-22']), 1.12, now)).toBe(1.49);
  });

  it('what is no offer', () => {
    expect(dearerBefore([], 1, now)).toBeNull(); // never read before
    expect(dearerBefore(readings([2, '2026-11-22']), 2, now)).toBeNull(); // always this price
    expect(dearerBefore(readings([2, '2026-11-22'], [3, '2026-10-01']), 2, now)).toBeNull(); // for over a month
    expect(dearerBefore(readings([3.29, '2026-12-20'], [3.4, '2026-12-01']), 3.29, now)).toBeNull(); // a few cents
    expect(dearerBefore(readings([2, '2026-12-20'], [3, '2026-12-19'], [2, '2026-09-01']), 2, now)).toBeNull(); // dearer for one night
    expect(dearerBefore(readings([2, '2026-12-20'], [9, '2026-11-01']), 2, now)).toBeNull(); // another pack
    expect(dearerBefore(readings([3, '2026-12-20'], [2, '2026-11-01']), 3, now)).toBeNull(); // became dearer
  });

  it('only with the label, and only what the app does not have already', () => {
    const history = readings([2, '2026-12-14'], [3, '2026-11-01']);
    const r = shelfOffers([product(1, 2), product(2, 2, []), product(3, 2), product(4, 2), product(5, 0)], {
      readings: new Map([['1', history], ['2', history], ['3', history]]), known: new Set(['3']), now,
    });
    expect(r.offers.map((o: { product: { code: number }; before: number }) => [o.product.code, o.before])).toEqual([[1, 3]]);
    expect([r.labelled, r.left]).toEqual([3, { 'in the app already': 1, 'no dearer price within a month': 1 }]);
  });
});
