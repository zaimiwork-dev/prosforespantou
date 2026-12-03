import { describe, expect, it } from 'vitest';
import { scopeComparison, type ScopedRow } from './comparison-scope';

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
