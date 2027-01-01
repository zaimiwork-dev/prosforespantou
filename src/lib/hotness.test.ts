import { describe, it, expect } from 'vitest';
import { computeHotScore, CHEAPEST_BOOST, estimateHotScore, isStaple, spreadScores, type Spreadable } from './hotness';

const now = new Date('2027-01-15T08:00:00Z');
const milk = { productName: 'Μάρκα Γάλα 1lt', shelf: { cat: 'dairy', sub: 'milk', leaf: 'uht' }, now };
const gum = { productName: 'Μάρκα Τσίχλα Δυόσμος 13gr', shelf: { cat: 'snacks', sub: 'candy' }, now };

describe('computeHotScore: what homes buy', () => {
  it('milk at a proven good price outranks chewing gum with a 1+1', () => {
    const a = computeHotScore({ ...milk, priceVerdict: 'lowest' });
    const b = computeHotScore({ ...gum, description: '1+1 ΔΩΡΟ', saving: { percent: 50, euros: 0.5 } });
    expect(a).toBeGreaterThan(b + 5);
  });
  it('the same saving is worth more on what people buy', () => {
    const gain = (o: typeof milk | typeof gum) => computeHotScore({ ...o, saving: { percent: 30, euros: 1 } }) - computeHotScore(o);
    expect(gain(milk)).toBeGreaterThan(gain(gum));
    expect(gain(gum)).toBeGreaterThan(0);
  });
  it('a product many stores sell is one people know', () => {
    expect(computeHotScore({ ...milk, stores: 7 })).toBeGreaterThan(computeHotScore({ ...milk, stores: 1 }));
    expect(computeHotScore({ ...milk, stores: 9 })).toBe(computeHotScore({ ...milk, stores: 8 }));
  });
  it('isStaple reads the shelf', () => {
    expect(isStaple(milk)).toBe(true);
    expect(isStaple({ productName: 'Nivea Γαλάκτωμα Σώματος', shelf: { cat: 'care', sub: 'body', leaf: 'moist' } })).toBe(false);
  });
});

describe('computeHotScore: how good the price is', () => {
  it('follows our own price history, not a label', () => {
    const at = (priceVerdict: string | null) => computeHotScore({ ...milk, priceVerdict });
    expect(at('lowest')).toBeGreaterThan(at('good'));
    expect(at('good')).toBeGreaterThan(at('fair'));
    expect(at('fair')).toBeGreaterThan(at('high'));
    expect(at('usual')).toBe(at('high'));
    expect(at(null)).toBe(at('whatever'));
    expect(computeHotScore({ ...milk, description: 'SUPER ΠΡΟΣΦΟΡΑ' })).toBe(computeHotScore(milk));
  });
  it('a better price elsewhere counts against it, the cheapest of all for it', () => {
    const cheapest = computeHotScore({ ...milk, cheapestInCluster: true, comparisonCount: 3 });
    const alone = computeHotScore({ ...milk, comparisonCount: 0 });
    const dearer = computeHotScore({ ...milk, cheapestInCluster: false, comparisonCount: 3 });
    expect(cheapest).toBeGreaterThan(alone);
    expect(alone).toBeGreaterThan(dearer);
    expect(cheapest - alone).toBeLessThanOrEqual(CHEAPEST_BOOST);
  });
  it('1+1 is half price even when the card prints no percent, «11+1» is not', () => {
    expect(computeHotScore({ ...milk, description: '1+1 ΔΩΡΟ' })).toBeGreaterThan(computeHotScore({ ...milk, description: '2+1 ΔΩΡΟ' }));
    expect(computeHotScore({ ...milk, description: '11+1 ΔΩΡΟ' })).toBe(computeHotScore(milk));
  });
  it('cheap per kilo for its kind beats a big percent on a dear one', () => {
    const cheap = computeHotScore({ ...milk, unitRank: 0.05, saving: { percent: 30, euros: 1 } });
    const dear = computeHotScore({ ...milk, unitRank: 0.95, saving: { percent: 50, euros: 1 } });
    expect(cheap).toBeGreaterThan(dear);
    expect(computeHotScore({ ...milk, unitRank: null })).toBe(computeHotScore({ ...milk, unitRank: 0.5 }));
  });
  it('sold out in the e-shop leads no list', () => {
    const best = { ...milk, stores: 8, priceVerdict: 'lowest', cheapestInCluster: true };
    expect(computeHotScore({ ...best, description: 'Εξαντλημένο online' })).toBeLessThanOrEqual(computeHotScore({ ...milk, stores: 8 }));
  });
});

describe('computeHotScore: our own shoppers', () => {
  it('one shopper moves nothing, several do, and nothing runs away', () => {
    const by = (clicks: number) => computeHotScore({ ...milk, clicks }) - computeHotScore(milk);
    expect(by(1)).toBe(0);
    expect(by(4)).toBeGreaterThan(10);
    expect(by(4)).toBeLessThan(20);
    expect(by(4) - by(1)).toBeGreaterThan(3 * (by(25) - by(21)));
    expect(computeHotScore({ ...milk, listAdds: 1 })).toBe(computeHotScore(milk));
  });
  it('putting it on a list says more than opening it', () => {
    expect(computeHotScore({ ...milk, listAdds: 3 })).toBeGreaterThan(computeHotScore({ ...milk, clicks: 3 }));
  });
});

describe('the shuffle of equals', () => {
  it('is steady and smaller than any real difference', () => {
    const a = computeHotScore({ ...milk, jitterKey: 'row-a' });
    const b = computeHotScore({ ...milk, jitterKey: 'row-b' });
    expect(a).toBe(computeHotScore({ ...milk, jitterKey: 'row-a' }));
    expect(a).not.toBe(b);
    expect(Math.abs(a - b)).toBeLessThan(1);
  });
});

describe('spreadScores', () => {
  const row = (id: string, score: number, o: Partial<Spreadable> = {}): Spreadable => ({ id, score, store: 'ab', shelf: 'dairy/milk', product: null, name: `Μάρκα${id} κάτι`, ...o });
  const order = (rows: Spreadable[]) => { const m = spreadScores(rows); return [...rows].sort((a, b) => m.get(b.id)! - m.get(a.id)!).map((r) => r.id); };

  it('the best offer of another shelf comes before the third of this one', () => {
    const rows = [row('m1', 30), row('m2', 29.5), row('m3', 29), row('oil', 26, { shelf: 'cooking/oil' }), row('egg', 25.5, { shelf: 'dairy/eggs' })];
    expect(order(rows).slice(0, 3)).toEqual(['m1', 'oil', 'egg']);
  });
  it('inside one shelf of one store the order stays what the offers earned', () => {
    const rows = Array.from({ length: 30 }, (_, i) => row(`r${i}`, 30 - i * 0.3));
    expect(order([...rows].reverse())).toEqual(rows.map((r) => r.id));
  });
  it('the same product in a second store waits', () => {
    const rows = [row('a', 30, { product: 'p' }), row('b', 29.9, { product: 'p', store: 'lidl', shelf: 'x/y' }), row('c', 27, { store: 'bazaar', shelf: 'z/w', product: 'q' })];
    expect(order(rows)).toEqual(['a', 'c', 'b']);
  });
  it('one softener in four scents at one price is one offer', () => {
    const soft = (id: string, score: number, price = 2.98) => row(id, score, { store: 'galaxias', shelf: 'home/laundry/softener', name: `Cajoline άρωμα ${id}`, price });
    const rest = Array.from({ length: 6 }, (_, i) => row(`x${i}`, 24 - i * 0.1, { shelf: `s/${i}`, store: `σ${i}` }));
    expect(order([soft('a', 30), soft('b', 29.9), soft('c', 29.8), ...rest]).slice(0, 7)).toEqual(['a', 'x0', 'x1', 'x2', 'x3', 'x4', 'x5']);
  });
  it('a store with many good offers does not fill the page, and one with less to prove takes part', () => {
    const rows = [
      ...Array.from({ length: 200 }, (_, i) => row(`big${i}`, 35 - i * 0.02, { shelf: `s/${i}`, store: 'mymarket' })),
      ...Array.from({ length: 30 }, (_, i) => row(`small${i}`, 25 - i * 0.02, { shelf: `t/${i}`, store: 'lidl' })),
    ];
    expect(order(rows).slice(0, 40).filter((id) => id.startsWith('small')).length).toBeGreaterThanOrEqual(8);
  });
  it('is never below zero (search adds a tenth of it to a match)', () => {
    const m = spreadScores(Array.from({ length: 500 }, (_, i) => row(`r${i}`, 5)));
    expect(Math.min(...m.values())).toBeGreaterThan(0);
  });
  it('what an importer writes for a new offer waits below the day’s best', () => {
    const best = { ...milk, stores: 8, priceVerdict: 'lowest', cheapestInCluster: true, saving: { percent: 50, euros: 2 } };
    expect(estimateHotScore(best)).toBeLessThan(15);
    expect(estimateHotScore(best)).toBeGreaterThan(estimateHotScore(gum));
  });
});
