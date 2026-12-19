import { describe, it, expect } from 'vitest';
import { pickShelfRows, SHELF_PRICE_MAX_AGE_DAYS, ownItemSnapshots } from './shelf-comparison';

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

  it('an OLD snapshot from a FRESH chain is still shown — stable prices have no recent row', () => {
    const rows = pickShelfRows({
      snapshots: [{ supermarket: 'ab', price: 2.0, recordedAt: daysAgo(45) }],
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

  it('carries the feed check time (checkedAt) separately from the price-change time', () => {
    const rows = pickShelfRows({
      snapshots: [{ supermarket: 'ab', price: 2.0, recordedAt: daysAgo(30) }],
      excludedChains: [],
      freshChains: ALL_FRESH,
      now: NOW,
    });
    expect(rows[0].recordedAt).toBe(daysAgo(30));
    expect(rows[0].checkedAt).toBe(daysAgo(1));
  });

  it('applies the sanity cap: a half-year-old snapshot is not a shelf price', () => {
    const rows = pickShelfRows({
      snapshots: [{ supermarket: 'ab', price: 2.0, recordedAt: daysAgo(SHELF_PRICE_MAX_AGE_DAYS + 1) }],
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
