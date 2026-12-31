import { describe, expect, it } from 'vitest';
import { claimsOf, sameMeasure, scopeComparison, type ScopedRow } from './comparison-scope';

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

describe('sameMeasure', () => {
  const at = (per: string | null, kind: ScopedRow['kind'] = 'shelf') => ({ kind, unit: per ? { per, value: 1 } : null });
  const pers = (rows: { unit: { per: string } | null }[]) => sameMeasure(rows as ReturnType<typeof at>[]).map((r) => r.unit?.per ?? null);
  it('keeps the measure most rows have', () => {
    expect(pers([at('κιλό'), at('ρολό', 'current'), at('ρολό'), at(null)])).toEqual([null, 'ρολό', 'ρολό', null]);
    expect(pers([at('κιλό', 'current'), at('ρολό'), at('ρολό')])).toEqual([null, 'ρολό', 'ρολό']);
  });
  it('a tie goes to the offer on the page, and one measure stays as it is', () => {
    expect(pers([at('ρολό'), at('κιλό', 'current')])).toEqual([null, 'κιλό']);
    expect(pers([at('κιλό', 'current'), at('κιλό')])).toEqual(['κιλό', 'κιλό']);
  });
});

describe('«Φθηνότερο εδώ κατά …»', () => {
  it('counts a gift or a members\' price at the other store', () => {
    // Lurpak 500g, 2026-12-31: Lidl 9,16 €, with Lidl Plus 5,43 €.
    expect(claimsOf([row('mymarket', 5.38, 'current'), { ...row('lidl', 9.16), lowest: 5.43 }], false).lead).toBeCloseTo(0.05);
    // Whiskas 0,78 € here, 2+1 at Μασούτης at 0,80 €: no saving to speak of.
    expect(claimsOf([row('galaxias', 0.78, 'current'), { ...row('masoutis', 0.8, 'offer'), lowest: 0.53 }], false).lead).toBe(0);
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
