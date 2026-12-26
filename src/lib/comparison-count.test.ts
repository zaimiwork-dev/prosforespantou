import { describe, it, expect } from 'vitest';
import { comparisonChainCount, comparisonRivals } from './comparison-count';
// The rules under test, with every pair confirmed by the AI check.
const ALL_SAME = () => 'same' as const;
import { pairKey, type Verdict } from './comparison-verdict';

const NOW = new Date('2026-07-08T12:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86400000);
// Chains whose catalog feed is alive (lib/feed-freshness). lidl deliberately
// absent in most cases: a dead feed renders no shelf row.
const FRESH = new Map([
  ['ab', daysAgo(1).toISOString()],
  ['kritikos', daysAgo(1).toISOString()],
]);

const source = { productName: 'ΗΒΗ Πορτοκαλάδα με ανθρακικό 1,5lt', supermarket: 'masoutis' };

describe('comparisonChainCount', () => {
  it('counts distinct OTHER chains with a comparable offer', () => {
    const n = comparisonChainCount({
      source,
      clusterOffers: [
        { productName: 'ΗΒΗ Πορτοκαλάδα με ανθρακικό 1,5lt', supermarket: 'ab' },
        { productName: 'ΗΒΗ Πορτοκαλάδα ανθρακικό 1,5lt', supermarket: 'kritikos' },
      ],
      verdictOf: ALL_SAME,
      now: NOW,
    });
    expect(n).toBe(2);
  });

  it('does not count the source chain itself (web+leaflet twin rows)', () => {
    const n = comparisonChainCount({
      source,
      clusterOffers: [{ productName: source.productName, supermarket: 'masoutis' }],
      verdictOf: ALL_SAME,
      now: NOW,
    });
    expect(n).toBe(0);
  });

  it('blocks variant mismatches exactly like the sheet does', () => {
    const n = comparisonChainCount({
      source: { productName: 'Palmolive Αφρόλουτρο Μέλι 650ml', supermarket: 'masoutis' },
      clusterOffers: [{ productName: 'Palmolive Αφρόλουτρο Αμύγδαλο 650ml', supermarket: 'ab' }],
      verdictOf: ALL_SAME,
      now: NOW,
    });
    expect(n).toBe(0);
  });

  it('adds barcode-gated shelf chains, latest-per-chain and feed-freshness-gated', () => {
    const n = comparisonChainCount({
      source,
      clusterOffers: [],
      barcodeBacked: true,
      snapshots: [
        { supermarket: 'ab', price: 1.85, recordedAt: daysAgo(2) },
        { supermarket: 'ab', price: 1.79, recordedAt: daysAgo(5) }, // older dup, same chain
        { supermarket: 'lidl', price: 1.6, recordedAt: daysAgo(1) }, // feed not fresh → out
      ],
      freshChains: FRESH,
      verdictOf: ALL_SAME,
      now: NOW,
    });
    expect(n).toBe(1);
  });

  it('a mis-filed item on the product record is not a shelf row (Τορτελίνια ← Προσούτο, 12-04)', () => {
    const names: Record<string, string> = { a1: 'BARILLA Ζυμαρικά Τορτελίνι Με Τυρί 250gr', k1: 'Barilla Collezione Τορτελίνι Με Προσούτο & Τυρί 250γρ.' };
    const rows = comparisonRivals({
      source: { productName: 'BARILLA Collezione Τορτελίνια με Τυρί 250g', supermarket: 'sklavenitis' },
      clusterOffers: [],
      barcodeBacked: true,
      snapshots: [
        { supermarket: 'ab', price: 3.59, recordedAt: daysAgo(2), chainItemcode: 'a1' } as never,
        { supermarket: 'kritikos', price: 3.44, recordedAt: daysAgo(2), chainItemcode: 'k1' } as never,
      ],
      snapshotName: (sn) => names[sn.chainItemcode ?? ''],
      freshChains: FRESH,
      verdictOf: ALL_SAME,
      now: NOW,
    });
    expect(rows.map((r) => r.supermarket)).toEqual(['ab']);
  });

  it('an old snapshot the feed saw yesterday still counts (stable prices have no recent row)', () => {
    const n = comparisonChainCount({
      source,
      clusterOffers: [],
      barcodeBacked: true,
      snapshots: [{ supermarket: 'ab', price: 1.85, recordedAt: daysAgo(190), lastSeenAt: daysAgo(1) }],
      freshChains: FRESH,
      verdictOf: ALL_SAME,
      now: NOW,
    });
    expect(n).toBe(1);
  });

  it('without a fresh-chains map no shelf chain counts (fail closed)', () => {
    const n = comparisonChainCount({
      source,
      clusterOffers: [],
      barcodeBacked: true,
      snapshots: [{ supermarket: 'ab', price: 1.85, recordedAt: daysAgo(2) }],
      verdictOf: ALL_SAME,
      now: NOW,
    });
    expect(n).toBe(0);
  });

  it('ignores snapshots entirely without a barcode', () => {
    const n = comparisonChainCount({
      source,
      clusterOffers: [],
      barcodeBacked: false,
      snapshots: [{ supermarket: 'ab', price: 1.85, recordedAt: daysAgo(2) }],
      freshChains: FRESH,
      verdictOf: ALL_SAME,
      now: NOW,
    });
    expect(n).toBe(0);
  });

  it('excludes shelf chains whose cluster offer was guard-dropped (mapping risk)', () => {
    const n = comparisonChainCount({
      source: { productName: 'Palmolive Αφρόλουτρο Μέλι 650ml', supermarket: 'masoutis' },
      clusterOffers: [
        // Different variant → offer row is dropped by the guard, but the chain
        // must STILL be excluded from shelf rows (same stale-mapping risk).
        { productName: 'Palmolive Αφρόλουτρο Αμύγδαλο 650ml', supermarket: 'ab' },
      ],
      barcodeBacked: true,
      snapshots: [
        { supermarket: 'ab', price: 2.1, recordedAt: daysAgo(1) },
        { supermarket: 'kritikos', price: 2.3, recordedAt: daysAgo(1) },
      ],
      freshChains: FRESH,
      verdictOf: ALL_SAME,
      now: NOW,
    });
    expect(n).toBe(1); // kritikos only
  });

  it('merges offer chains and shelf chains without double counting', () => {
    const n = comparisonChainCount({
      source,
      clusterOffers: [{ productName: source.productName, supermarket: 'ab' }],
      barcodeBacked: true,
      snapshots: [
        { supermarket: 'ab', price: 1.9, recordedAt: daysAgo(1) }, // excluded (has offer)
        { supermarket: 'kritikos', price: 1.95, recordedAt: daysAgo(1) },
      ],
      freshChains: FRESH,
      verdictOf: ALL_SAME,
      now: NOW,
    });
    expect(n).toBe(2); // ab (offer) + kritikos (shelf)
  });

  it('hides a rival the AI check judged different, exactly like the sheet does', () => {
    const rival = { productName: 'ΗΒΗ Πορτοκαλάδα ανθρακικό 1,5lt', supermarket: 'ab' };
    const verdicts = new Map<string, Verdict>([
      [pairKey(source.supermarket, source.productName, rival.supermarket, rival.productName), 'different'],
    ]);
    const args = { source, clusterOffers: [rival], now: NOW };
    expect(comparisonChainCount({ ...args, verdictOf: ALL_SAME })).toBe(1);
    expect(comparisonChainCount({ ...args, verdictOf: (k: string) => verdicts.get(k) })).toBe(0);
    // Not judged yet: hidden until its first nightly check ('require-same').
    expect(comparisonChainCount(args)).toBe(0);
  });
});

describe('regular prices of another net size are not comparisons (persona test round 2)', () => {
  it('drops the shelf price of a 500g item from the sheet of a 1kg item', () => {
    const source = { id: 's', supermarket: 'sklavenitis', chainItemcode: '1674141', productName: 'ΦΑΓΕ Total Γιαούρτι Στραγγιστό 2% Χωρίς λακτόζη 1kg', discountedPrice: 3.75 };
    const snaps = [
      { supermarket: 'galaxias', price: 2.97, recordedAt: daysAgo(1), chainItemcode: '5201054002711' },
      { supermarket: 'ab', price: 5.76, recordedAt: daysAgo(1), chainItemcode: '7805207' },
    ];
    const names: Record<string, string> = { '5201054002711': 'ΦΑΓΕ TOTAL 2% 500ΓΡ.', '7805207': 'TOTAL Γιαούρτι Στραγγιστό 2% Χωρίς Λακτόζη 1kg' };
    const rows = comparisonRivals({
      source, clusterOffers: [], barcodeBacked: true, snapshots: snaps, freshChains: new Map([['galaxias', daysAgo(1).toISOString()], ['ab', daysAgo(1).toISOString()]]),
      verdictOf: ALL_SAME, snapshotName: (sn) => names[sn.chainItemcode ?? ''], now: NOW,
    });
    expect(rows.map((r) => r.supermarket)).toEqual(['ab']);
  });
});

// 2026-12-25: Μασούτης' tuna «2x160γρ.» and ΑΒ's «2X112 gr» carry one barcode.
describe('one tin, two weights', () => {
  const tuna = { productName: 'Rio Mare Τόνος σε Νερό 2x160γρ.', supermarket: 'masoutis', chainItemcode: '1' };
  const drained = 'RIO MARE Τόνος σε Νερό 2X112 gr';

  it('an item of the same-item group is a row, and says its weight', () => {
    const offer = { id: 'x', productName: drained, supermarket: 'ab', chainItemcode: '2', discountedPrice: 5.2 };
    expect(comparisonRivals({ source: tuna, clusterOffers: [], linkedOffers: [offer], verdictOf: ALL_SAME, now: NOW }))
      .toEqual([{ supermarket: 'ab', price: 5.2, rowType: 'offer', offerId: 'x', name: 'RIO MARE Τόνος σε Νερό, 2×112g στραγγισμένο' }]);
    // On the same product record only, by a name guess: another size.
    expect(comparisonRivals({ source: tuna, clusterOffers: [offer], verdictOf: ALL_SAME, now: NOW })).toEqual([]);
  });

  it('so is its regular price', () => {
    const snap = { supermarket: 'ab', price: 5.9, recordedAt: daysAgo(1), chainItemcode: '2' };
    const rows = comparisonRivals({ source: tuna, clusterOffers: [], linkedSnapshots: [snap], snapshotName: () => drained, freshChains: FRESH, verdictOf: ALL_SAME, now: NOW });
    expect(rows.map((r) => [r.supermarket, r.price, r.rowType, r.name])).toEqual([['ab', 5.9, 'shelf', 'RIO MARE Τόνος σε Νερό, 2×112g στραγγισμένο']]);
    expect(comparisonRivals({ source: tuna, clusterOffers: [], barcodeBacked: true, snapshots: [snap], snapshotName: () => drained, freshChains: FRESH, verdictOf: ALL_SAME, now: NOW })).toEqual([]);
  });
});
