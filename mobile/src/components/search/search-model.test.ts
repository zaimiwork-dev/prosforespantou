import { describe, expect, it } from 'vitest';
import type { DealCard } from '@/lib/api';
import {
  applyFacets,
  chainFacets,
  departmentFacets,
  nextSort,
  sortDeals,
  relatedFrom,
  splitHighlight,
  toggle,
  nappySize,
  sizeFacets,
  wantsCatalog,
} from './search-model';

const deal = (id: string, over: Partial<DealCard> = {}): DealCard =>
  ({ id, chain: 'ab', category: 'Κάβα', price: 1, unit: null, ...over }) as DealCard;

const list: DealCard[] = [
  deal('a', { chain: 'ab', category: 'Γαλακτοκομικά & Είδη Ψυγείου', price: 1.5, unit: { per: 'λίτρο', value: 1.5 } }),
  deal('b', { chain: 'lidl', category: 'Γαλακτοκομικά & Είδη Ψυγείου', price: 0.9, unit: { per: 'λίτρο', value: 0.9 } }),
  deal('c', { chain: 'ab', category: 'Προσωπική Φροντίδα', price: 2.5, unit: null }),
  deal('d', { chain: 'masoutis', category: 'Άλλο', price: 0.5, unit: { per: 'μεζούρα', value: 0.1 } }),
  deal('e', { chain: 'ab', category: 'Γαλακτοκομικά & Είδη Ψυγείου', price: 3, unit: { per: 'κιλό', value: 1.2 } }),
];

describe('facets', () => {
  it('counts chains, biggest first', () => {
    expect(chainFacets(list)).toEqual([
      { id: 'ab', count: 3 },
      { id: 'lidl', count: 1 },
      { id: 'masoutis', count: 1 },
    ]);
  });

  it('counts departments, skips «Άλλο» and keeps the top N', () => {
    expect(departmentFacets(list, 4)).toEqual([
      { id: 'Γαλακτοκομικά & Είδη Ψυγείου', count: 3 },
      { id: 'Προσωπική Φροντίδα', count: 1 },
    ]);
    expect(departmentFacets(list, 1)).toHaveLength(1);
  });

  it('adds choices inside a group and narrows across groups', () => {
    const ids = (s: Parameters<typeof applyFacets>[1]) => applyFacets(list, s).map((d) => d.id);
    expect(ids({ chains: [], categories: [] })).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(ids({ chains: ['ab', 'lidl'], categories: [] })).toEqual(['a', 'b', 'c', 'e']);
    expect(ids({ chains: ['ab'], categories: ['Γαλακτοκομικά & Είδη Ψυγείου'] })).toEqual(['a', 'e']);
  });

  it('toggles a choice on and off without mutating', () => {
    const a = ['ab'];
    expect(toggle(a, 'lidl')).toEqual(['ab', 'lidl']);
    expect(toggle(a, 'ab')).toEqual([]);
    expect(a).toEqual(['ab']);
  });
});

describe('sortDeals', () => {
  const ids = (s: Parameters<typeof sortDeals>[1]) => sortDeals(list, s).map((d) => d.id);

  it('keeps the server order for relevance', () => {
    expect(ids('relevance')).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('sorts by shelf price, cheapest first', () => {
    expect(ids('price')).toEqual(['d', 'b', 'a', 'c', 'e']);
  });

  it('sorts by €/κιλό-λίτρο; rows without a comparable unit price go last, in server order', () => {
    expect(ids('unit')).toEqual(['b', 'e', 'a', 'c', 'd']);
  });

  it('keeps the full matches first in a price sort (persona test r2: pies above feta)', () => {
    const strong = new Set(['a', 'c', 'e']);
    expect(sortDeals(list, 'price', strong).map((d) => d.id)).toEqual(['a', 'c', 'e', 'd', 'b']);
    expect(sortDeals(list, 'relevance', strong).map((d) => d.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(sortDeals(list, 'price', new Set()).map((d) => d.id)).toEqual(['d', 'b', 'a', 'c', 'e']);
  });

  it('says where «Σχετικά» starts, so the screen can put a heading there (owner 12-16)', () => {
    const strong = new Set(['a', 'c', 'e']);
    expect(relatedFrom(sortDeals(list, 'price', strong), 'price', strong)).toBe(3);
    expect(relatedFrom(sortDeals(list, 'price', strong), 'relevance', strong)).toBeNull();
    expect(relatedFrom(sortDeals(list, 'price', new Set()), 'price', new Set())).toBeNull();
    // All of them full matches: one part, no heading.
    expect(relatedFrom(list, 'price', new Set(['a', 'b', 'c', 'd', 'e']))).toBeNull();
  });

  it('sorts toilet paper per roll when most results are priced per roll (round 5)', () => {
    const rolls = [
      deal('x', { unit: { per: 'ρολό', value: 0.42 } }),
      deal('y', { unit: { per: 'κιλό', value: 3.1 } }),
      deal('z', { unit: { per: 'ρολό', value: 0.31 } }),
    ];
    expect(sortDeals(rolls, 'unit').map((d) => d.id)).toEqual(['z', 'x', 'y']);
  });

  it('does not change the input array', () => {
    sortDeals(list, 'price');
    expect(list.map((d) => d.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('cycles the sort pill', () => {
    expect(nextSort('relevance')).toBe('price');
    expect(nextSort('unit')).toBe('discount');
    expect(nextSort('discount')).toBe('relevance');
  });

  it('«Μεγαλύτερη έκπτωση» puts the biggest printed saving first, no saving last', () => {
    const mk = (id: string, percent: number | null) => ({ id, price: 1, percent, baseline: null, unit: null }) as never;
    expect(sortDeals([mk('a', 10), mk('b', null), mk('c', 40)], 'discount').map((d: { id: string }) => d.id)).toEqual(['c', 'a', 'b']);
  });
});

describe('splitHighlight', () => {
  const join = (p: ReturnType<typeof splitHighlight>) => p.map((x) => (x.bold ? `[${x.text}]` : x.text)).join('');

  it('bolds the typed start of a phrase', () => {
    expect(join(splitHighlight('Nescafe Classic', 'nesc'))).toBe('[Nesc]afe Classic');
  });

  it('ignores accents and final sigma, keeping the original spelling', () => {
    expect(join(splitHighlight('Γάλα Δέλτα', 'γαλ'))).toBe('[Γάλ]α Δέλτα');
    expect(join(splitHighlight('Καφές', 'καφεσ'))).toBe('[Καφές]');
    expect(join(splitHighlight('ΓΑΛΑ', 'γάλ'))).toBe('[ΓΑΛ]Α');
  });

  it('finds the start of a later word', () => {
    expect(join(splitHighlight('Γάλα Δέλτα Φρέσκο', 'φρεσ'))).toBe('Γάλα Δέλτα [Φρέσ]κο');
  });

  it('does not bold the middle of a word', () => {
    expect(splitHighlight('Μεγάλα', 'γαλ')).toEqual([{ text: 'Μεγάλα', bold: false }]);
  });

  it('is plain when nothing matches or nothing was typed', () => {
    expect(splitHighlight('Καφές', 'gala')).toEqual([{ text: 'Καφές', bold: false }]);
    expect(splitHighlight('Καφές', '  ')).toEqual([{ text: 'Καφές', bold: false }]);
  });

  it('handles a two-word query', () => {
    expect(join(splitHighlight('Nescafe Classic Gold', 'nescafe cl'))).toBe('[Nescafe Cl]assic Gold');
  });
});

describe('nappy sizes (persona test r3)', () => {
  it('reads the size from the name', () => {
    expect(nappySize('Pampers Active Baby Πάνες Νο5 (11-16kg) 42τεμ')).toBe('Νο 5');
    expect(nappySize('PAMPERS Premium Care Pants No 4+ 38 τεμάχια')).toBe('Νο 4+');
    expect(nappySize('Babylino Sensitive Πάνες Νο.6 (15-30kg)')).toBe('Νο 6');
    expect(nappySize('Pampers Μωρομάντηλα 99% Water 3x60')).toBeNull();
    expect(nappySize('ΝΟΥΝΟΥ Γάλα 1lt')).toBeNull();
  });
  it('offers size chips only for several sized nappies, and filters by them', () => {
    const ds = ['Pampers Πάνες Νο5 42τεμ', 'Pampers Πάνες Νο1 24τεμ', 'Pampers Pants Νο5 38τεμ', 'Pampers Μωρομάντηλα 3x60'].map((name, i) => deal(String(i), { name }));
    expect(sizeFacets(ds)).toEqual([{ id: 'Νο 1', count: 1 }, { id: 'Νο 5', count: 2 }]);
    expect(applyFacets(ds, { chains: [], categories: [], sizes: ['Νο 5'] }).map((d) => d.id)).toEqual(['0', '2']);
    expect(sizeFacets(ds.slice(0, 1))).toEqual([]);
  });
});

describe('wantsCatalog', () => {
  it('asks when nothing found is the thing itself', () => {
    expect(wantsCatalog(0, 0, 'φέτα', '')).toBe(true);
    expect(wantsCatalog(12, 0, 'φέτα', '')).toBe(true);
    expect(wantsCatalog(12, 3, 'φέτα', '')).toBe(false);
    // An older server does not say how many are full matches.
    expect(wantsCatalog(12, undefined, 'φέτα', '')).toBe(false);
  });
  // «φέτα», then a kind before the catalogue came: asked again. After it came: kept.
  it('does not ask twice for the same words, only after a cancelled ask', () => {
    expect(wantsCatalog(5, 0, 'φέτα', '')).toBe(true);
    expect(wantsCatalog(5, 0, 'φέτα', 'φέτα')).toBe(false);
    expect(wantsCatalog(5, 0, 'γάλα', 'φέτα')).toBe(true);
  });
});
