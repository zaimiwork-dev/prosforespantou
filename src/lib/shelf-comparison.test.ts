import { describe, it, expect } from 'vitest';
import { offerItemSnapshots, ownItemSnapshots, pickShelfRows, possiblyItemSnapshots, SHELF_LAST_SEEN_MAX_AGE_DAYS } from './shelf-comparison';

const NOW = new Date('2026-07-06T12:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86400000).toISOString();
// Every chain's feed is alive unless a test says otherwise.
const ALL_FRESH = new Map([
  ['ab', daysAgo(1)],
  ['kritikos', daysAgo(0.5)],
  ['masoutis', daysAgo(2)],
  ['lidl', daysAgo(3)],
]);

describe('pickShelfRows', () => {
  it('keeps only the latest snapshot per chain, sorted by price', () => {
    const rows = pickShelfRows({
      snapshots: [
        { supermarket: 'ab', price: 2.5, recordedAt: daysAgo(6) },
        { supermarket: 'ab', price: 2.1, recordedAt: daysAgo(1) },
        { supermarket: 'kritikos', price: 1.9, recordedAt: daysAgo(3) },
      ],
      excludedChains: [],
      freshChains: ALL_FRESH,
      now: NOW,
    });
    expect(rows.map((r) => [r.supermarket, r.price])).toEqual([
      ['kritikos', 1.9],
      ['ab', 2.1],
    ]);
    expect(rows[0].rowType).toBe('shelf');
    expect(rows[0].id).toBe('shelf:kritikos');
  });

  it('carries the latest snapshot\'s store item code, so the app can open that item (r8 Ελένη)', () => {
    const rows = pickShelfRows({
      snapshots: [
        { supermarket: 'ab', price: 2.5, recordedAt: daysAgo(6), chainItemcode: 'old' },
        { supermarket: 'ab', price: 2.1, recordedAt: daysAgo(1), chainItemcode: '7212345', name: 'Όλυμπος Γάλα 1lt' },
        { supermarket: 'lidl', price: 1.9, recordedAt: daysAgo(1) },
      ],
      excludedChains: [],
      freshChains: ALL_FRESH,
      now: NOW,
    });
    expect(rows.map((r) => [r.supermarket, r.code])).toEqual([
      ['lidl', null],
      ['ab', '7212345'],
    ]);
  });

  it('a price written 200 days ago and seen yesterday is still shown: it never changed (12-22)', () => {
    const rows = pickShelfRows({
      snapshots: [{ supermarket: 'ab', price: 2.0, recordedAt: daysAgo(200), lastSeenAt: daysAgo(1) }],
      excludedChains: [],
      freshChains: ALL_FRESH,
      now: NOW,
    });
    expect(rows.map((r) => r.supermarket)).toEqual(['ab']);
  });

  it('a chain whose feed is NOT fresh renders no row, however recent its snapshot', () => {
    const rows = pickShelfRows({
      snapshots: [
        { supermarket: 'ab', price: 2.0, recordedAt: daysAgo(1) },
        { supermarket: 'kritikos', price: 1.5, recordedAt: daysAgo(2) },
      ],
      excludedChains: [],
      freshChains: new Map([['kritikos', daysAgo(0.5)]]),
      now: NOW,
    });
    expect(rows.map((r) => r.supermarket)).toEqual(['kritikos']);
  });

  it('checkedAt is the day the store last had this price, not the day the feed ran', () => {
    const rows = pickShelfRows({
      snapshots: [{ supermarket: 'ab', price: 2.0, recordedAt: daysAgo(50), lastSeenAt: daysAgo(9) }],
      excludedChains: [],
      freshChains: ALL_FRESH,
      now: NOW,
    });
    expect(rows[0].recordedAt).toBe(daysAgo(50));
    expect(rows[0].checkedAt).toBe(daysAgo(9));
  });

  it('an item the store has not listed for a month is not shown, however alive the feed', () => {
    const rows = pickShelfRows({
      snapshots: [
        { supermarket: 'ab', price: 2.0, recordedAt: daysAgo(90), lastSeenAt: daysAgo(SHELF_LAST_SEEN_MAX_AGE_DAYS + 1) },
        { supermarket: 'lidl', price: 2.0, recordedAt: daysAgo(90), lastSeenAt: null },
      ],
      excludedChains: [],
      freshChains: ALL_FRESH,
      now: NOW,
    });
    expect(rows).toEqual([]);
  });

  it('the newest snapshot wins regardless of input order', () => {
    const rows = pickShelfRows({
      snapshots: [
        { supermarket: 'ab', price: 2.4, recordedAt: daysAgo(13) },
        { supermarket: 'ab', price: 2.2, recordedAt: daysAgo(4) },
      ],
      excludedChains: [],
      freshChains: ALL_FRESH,
      now: NOW,
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].price).toBe(2.2);
  });

  it('excludes chains that already appear as offers (or are the source chain)', () => {
    const rows = pickShelfRows({
      snapshots: [
        { supermarket: 'masoutis', price: 1.0, recordedAt: daysAgo(1) },
        { supermarket: 'lidl', price: 1.2, recordedAt: daysAgo(1) },
      ],
      excludedChains: ['masoutis'],
      freshChains: ALL_FRESH,
      now: NOW,
    });
    expect(rows.map((r) => r.supermarket)).toEqual(['lidl']);
  });

  it('rejects junk: null chain, non-positive or non-finite price, future timestamps', () => {
    const rows = pickShelfRows({
      snapshots: [
        { supermarket: null, price: 1.0, recordedAt: daysAgo(1) },
        { supermarket: 'ab', price: 0, recordedAt: daysAgo(1) },
        { supermarket: 'ab', price: NaN, recordedAt: daysAgo(1) },
        { supermarket: 'ab', price: 2.0, recordedAt: new Date(NOW.getTime() + 3600_000).toISOString() },
      ],
      excludedChains: [],
      freshChains: ALL_FRESH,
      now: NOW,
    });
    expect(rows).toEqual([]);
  });

  it('returns ISO timestamps for serialization across the server-action boundary', () => {
    const rows = pickShelfRows({
      snapshots: [{ supermarket: 'ab', price: 2.0, recordedAt: daysAgo(1) }],
      excludedChains: [],
      freshChains: ALL_FRESH,
      now: NOW,
    });
    expect(rows[0].recordedAt).toBe(daysAgo(1));
    expect(typeof rows[0].checkedAt).toBe('string');
  });
});

describe('ownItemSnapshots (linked item prices, 12-06)', () => {
  it('keeps the linked code, and code-less rows only when no other code is there', () => {
    const mixed = [{ chainItemcode: '5311', price: 2.04 }, { chainItemcode: '777', price: 3.44 }, { chainItemcode: null, price: 3.0 }];
    expect(ownItemSnapshots(mixed, '777').map((s) => s.price)).toEqual([3.44]);
    const codeless = [{ chainItemcode: null, price: 3.45 }, { chainItemcode: null, price: 2.59 }];
    expect(ownItemSnapshots(codeless, '0049072')).toHaveLength(2);
    expect(ownItemSnapshots([{ chainItemcode: '0049072', price: 3.45 }, { chainItemcode: null, price: 3.4 }], '0049072')).toHaveLength(2);
  });
});

// Pampers Premium Care Pants No4 (My Market, 2026-12-22): two packs on one
// product record, and the card said «κανονικά ~24,16 €» — the other pack's price.
describe('the readings of an offer\'s own item', () => {
  const two = [{ chainItemcode: '26451', price: 33.79 }, { chainItemcode: '26452', price: 24.16 }, { chainItemcode: null, price: 13.28 }];

  it('regular prices: its own code only, once another code is there', () => {
    expect(offerItemSnapshots(two, '26451').map((s) => s.price)).toEqual([33.79]);
  });

  it('a leaflet offer with a code of its own: all readings when they are one item\'s, none when they are several', () => {
    expect(offerItemSnapshots(two, 'leaflet-7')).toEqual([]);
    expect(offerItemSnapshots(two, null)).toEqual([]);
    expect(offerItemSnapshots([two[0], two[2]], 'leaflet-7')).toHaveLength(2);
  });

  it('evidence against a claim: readings without a code count too, another item\'s never', () => {
    expect(possiblyItemSnapshots(two, '26451').map((s) => s.price)).toEqual([33.79, 13.28]);
    expect(possiblyItemSnapshots(two, null)).toHaveLength(3);
  });
});
