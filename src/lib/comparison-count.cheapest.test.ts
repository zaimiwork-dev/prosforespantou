import { describe, it, expect } from 'vitest';
import { comparisonRivals, comparisonChainCount, isCheapestInCluster } from './comparison-count';
// The rules under test, with every pair confirmed by the AI check.
const ALL_SAME = () => 'same' as const;

const NOW = new Date('2026-09-16T12:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86400000);
const FRESH = new Map([
  ['ab', daysAgo(1).toISOString()],
  ['kritikos', daysAgo(1).toISOString()],
]);
const NAME = 'ΗΒΗ Πορτοκαλάδα με ανθρακικό 1,5lt';
const source = { productName: NAME, supermarket: 'masoutis', discountedPrice: 1.49 };

describe('comparisonRivals', () => {
  it('returns the sheet’s other-chain rows with their prices, offers and shelf alike', () => {
    const rivals = comparisonRivals({
      source,
      clusterOffers: [
        { productName: NAME, supermarket: 'ab', discountedPrice: 1.59 },
        { productName: NAME, supermarket: 'masoutis', discountedPrice: 1.39 }, // own chain: not a rival
      ],
      barcodeBacked: true,
      snapshots: [{ supermarket: 'kritikos', price: 1.85, recordedAt: daysAgo(3) }],
      freshChains: FRESH,
      verdictOf: ALL_SAME,
      now: NOW,
    });
    expect(rivals).toEqual([
      { supermarket: 'ab', price: 1.59, rowType: 'offer', name: 'ΗΒΗ Πορτοκαλάδα με ανθρακικό 1,5lt' },
      { supermarket: 'kritikos', price: 1.85, rowType: 'shelf', name: null, recordedAt: daysAgo(3).toISOString(), checkedAt: daysAgo(3).toISOString() },
    ]);
  });

  it('the chip count is derived from the same rows (lockstep)', () => {
    const args = {
      source,
      clusterOffers: [{ productName: NAME, supermarket: 'ab', discountedPrice: 1.59 }],
      barcodeBacked: true,
      snapshots: [{ supermarket: 'kritikos', price: 1.85, recordedAt: daysAgo(3) }],
      freshChains: FRESH,
      verdictOf: ALL_SAME,
      now: NOW,
    };
    expect(comparisonChainCount(args)).toBe(new Set(comparisonRivals(args).map((r) => r.supermarket)).size);
  });
});

describe('isCheapestInCluster', () => {
  it('true when no rival row is cheaper; a tie still counts', () => {
    expect(isCheapestInCluster(1.49, [
      { supermarket: 'ab', price: 1.59, rowType: 'offer' },
      { supermarket: 'kritikos', price: 1.49, rowType: 'shelf' },
    ])).toBe(true);
  });

  it('false when any rival is cheaper, including a plain shelf price', () => {
    expect(isCheapestInCluster(1.49, [
      { supermarket: 'ab', price: 1.59, rowType: 'offer' },
      { supermarket: 'kritikos', price: 1.45, rowType: 'shelf' },
    ])).toBe(false);
  });

  it('the same price everywhere is no claim; one dearer store is enough', () => {
    const at = (supermarket: string, price: number) => ({ supermarket, price, rowType: 'offer' as const });
    expect(isCheapestInCluster(1.13, [at('ab', 1.13), at('bazaar', 1.13)])).toBe(false);
    expect(isCheapestInCluster(1.13, [at('ab', 1.13), at('bazaar', 1.29)])).toBe(true);
  });

  it('a store that gives it for less with a gift blocks the claim', () => {
    const twoPlusOne = { supermarket: 'masoutis', price: 0.78, rowType: 'offer' as const, each: 0.52 };
    const dearer = { supermarket: 'ab', price: 0.9, rowType: 'offer' as const };
    expect(isCheapestInCluster(0.78, [twoPlusOne, dearer])).toBe(false);
    expect(isCheapestInCluster(0.78, [twoPlusOne, dearer], 0.39)).toBe(true); // 1+1 here
  });

  it('no rival → no claim', () => {
    expect(isCheapestInCluster(1.49, [])).toBe(false);
  });

  it('an unknown rival price blocks the claim; a missing source price never claims', () => {
    expect(isCheapestInCluster(1.49, [{ supermarket: 'ab', price: null, rowType: 'offer' }])).toBe(false);
    expect(isCheapestInCluster(null, [{ supermarket: 'ab', price: 2, rowType: 'offer' }])).toBe(false);
  });
});
