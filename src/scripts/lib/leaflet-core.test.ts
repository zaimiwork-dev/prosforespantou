import { describe, expect, it } from 'vitest';
import { pairUp, troublesIn } from './leaflet-core.mjs';

describe('pairUp', () => {
  it('finds the pairs that stand closest all together, and leaves one alone rather than force it', () => {
    const far: Record<string, Record<string, number>> = { a: { x: 1, y: 2 }, b: { x: 2, y: 60 }, c: {} };
    const pairs = pairUp(['a', 'b', 'c'], ['x', 'y'], (p: string, n: string) => far[p][n] ?? Infinity);
    expect([...pairs]).toEqual(expect.arrayContaining([['a', 'y'], ['b', 'x']]));
    expect(pairs.has('c')).toBe(false);
  });

  it('does not try every order of nine that are alike', () => {
    const nine = Array.from({ length: 9 }, (_, i) => i);
    let asked = 0;
    const pairs = pairUp(nine, nine, () => { asked++; return 1; });
    expect(pairs.size).toBe(9);
    expect(asked).toBeLessThan(5000); // a million before
  });
});

describe('troublesIn', () => {
  const page = (no: number, words = 5) => ({ no, runs: Array(words).fill('word') });
  const offers = (...fits: [number, boolean | null][]) => fits.flatMap(([n, f]) => Array(n).fill(f)).map((f: boolean | null, i) => ({ page: (i % 8) + 1, fits: f }));
  const eight = [1, 2, 3, 4, 5, 6, 7, 8];
  const leaflet = { pages: eight.map((no) => page(no)), offers: offers([20, true]), fits: (o: { fits: boolean | null }) => o.fits, left: [] as { page: number }[], fewest: 20, proven: 0.3 };
  it('has nothing against a good leaflet, and says what is wrong with another', () => {
    expect(troublesIn(leaflet)).toEqual([]);
    expect(troublesIn({ ...leaflet, pages: eight.map((no) => page(no, no > 5 ? 0 : 5)) })).toEqual(['3 of 8 pages have no words']);
    expect(troublesIn({ ...leaflet, offers: offers([19, true]) })).toEqual(['only 19 offers']);
    expect(troublesIn({ ...leaflet, offers: offers([5, true], [15, null]) })).toEqual(['only 5 of 20 prices could be checked against the price per kilo']);
    expect(troublesIn({ ...leaflet, offers: offers([17, true], [3, false]) })).toEqual(['3 of 20 prices do not agree with the price per kilo']);
    expect(troublesIn({ ...leaflet, left: Array(4).fill({ page: 1 }) })).toEqual(['4 of 24 prices could not be read']);
    // Three pages whose prices are in letters nobody knows: nothing else tells of them.
    expect(troublesIn({ ...leaflet, offers: leaflet.offers.map((o) => ({ ...o, page: (o.page % 5) + 1 })) })).toEqual(['3 of 8 pages have words but no price']);
  });
});
