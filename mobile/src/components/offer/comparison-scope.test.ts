import { describe, expect, it } from 'vitest';
import { claimsOf, scopeComparison, type ScopedRow } from './comparison-scope';

const row = (chain: string, price: number, kind: ScopedRow['kind'] = 'shelf') => ({ chain, price, kind });
const rows = [row('mymarket', 1.8), row('ab', 2.0, 'current'), row('bazaar', 2.1), row('sklavenitis', 2.2)];
const names = (r: { chain: string | null }[]) => r.map((x) => x.chain);

describe('scopeComparison', () => {
  it('keeps my stores plus the one cheaper store elsewhere', () => {
    const s = scopeComparison(rows, ['ab', 'sklavenitis'], false);
    expect(names(s.shown)).toEqual(['mymarket', 'ab', 'sklavenitis']);
    expect(s.hidden).toBe(1);
  });
  it('drops other stores when mine is already cheapest', () => {
    const s = scopeComparison([row('ab', 1.5, 'current'), row('bazaar', 2.1), row('sklavenitis', 2.2)], ['ab', 'sklavenitis'], false);
    expect(names(s.shown)).toEqual(['ab', 'sklavenitis']);
    expect(s.hidden).toBe(1);
  });
  it('shows everything when asked or when no stores are chosen', () => {
    expect(scopeComparison(rows, ['ab'], true).shown).toHaveLength(4);
    expect(scopeComparison(rows, [], false).shown).toHaveLength(4);
    expect(scopeComparison(rows, null, false).hidden).toBe(0);
  });
});

describe('an offer that has ended', () => {
  // 1,50 € until yesterday at ΑΒ, 2,10 € and 2,20 € today elsewhere.
  const ended = [row('ab', 1.5, 'current'), row('bazaar', 2.1), row('sklavenitis', 2.2)];
  it('is not «Φθηνότερα» and saves nothing: the cheapest is one that can still be paid', () => {
    expect(claimsOf(ended, true)).toEqual({ cheapest: 2.1, lead: 0 });
    const live = claimsOf(ended, false);
    expect(live.cheapest).toBe(1.5);
    expect(live.lead).toBeCloseTo(0.6);
    expect(claimsOf([row('ab', 1.5, 'current')], true)).toEqual({ cheapest: Infinity, lead: 0 });
  });
  it('does not hide the one cheaper store elsewhere', () => {
    expect(names(scopeComparison(ended, ['ab', 'sklavenitis'], false, true).shown)).toEqual(['ab', 'bazaar', 'sklavenitis']);
    expect(names(scopeComparison(ended, ['ab', 'sklavenitis'], false, false).shown)).toEqual(['ab', 'sklavenitis']);
  });
});
