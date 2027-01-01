import { describe, expect, it } from 'vitest';
import { planTypeFacets, placeOf, typeOf } from './search-facets';

const D = 'Πρωινό & Ροφήματα';
const row = (productName: string, category = D, ptype: string | null = null) => ({ productName, category, ptype });

describe('typeOf', () => {
  it('places an offer with no product by its title', () => {
    expect(typeOf(row('Λουμίδης Παπαγάλος Ελληνικός Καφές 193g'))).toEqual({ key: 'drinks/coffee/greek', label: 'Ελληνικός' });
  });
  it('uses the product placement, and finds the leaf by name when the stored row predates it', () => {
    expect(typeOf(row('Γάλα Υψηλής Παστερίωσης 1lt', 'Γαλακτοκομικά & Είδη Ψυγείου', 'dairy/milk'))).toEqual({ key: 'dairy/milk/uht', label: 'Υψηλής παστερίωσης' });
    expect(typeOf(row('Whatever', D, 'drinks/coffee/filter'))?.key).toBe('drinks/coffee/filter');
    expect(typeOf(row('Whatever', D, 'dairy/yogurt'))?.key).toBe('dairy/yogurt');
  });
  it('ignores a stored path the tree does not have', () => {
    expect(placeOf(row('Jacobs Καφές Φίλτρου 250g', D, 'nope/nope/nope'))?.leaf).toBe('filter');
  });
  it('is null for what the tree does not place', () => {
    expect(typeOf(row('Μαξιλάρι Livarno 40x40', 'Άλλο'))).toBeNull();
  });
});

describe('planTypeFacets', () => {
  const t = (key: string, label = key) => ({ key, label });
  const all = (n: number) => Array.from({ length: n }, () => true);
  const plan = (kinds: ReturnType<typeof t>[], strong = all(kinds.length)) => planTypeFacets(kinds, strong);
  it('is empty for one kind, or when no two kinds have two results each', () => {
    expect(plan([t('g/s/a'), t('g/s/a'), t('g/s/a')]).facets).toEqual([]);
    expect(plan([t('g/s/a'), t('g/s/a'), t('g/s/b')]).facets).toEqual([]);
    expect(planTypeFacets([null, null], [true, true]).facets).toEqual([]);
  });
  it('lists kinds with at least two results, biggest first, ties in relevance order', () => {
    const f = plan([t('g/s/b'), t('g/s/a'), t('g/s/a'), t('g/s/c'), t('g/s/b'), t('g/s/a'), t('g/s/d'), t('g/s/c')]).facets;
    expect(f.map((x) => [x.key, x.count])).toEqual([['g/s/a', 3], ['g/s/b', 2], ['g/s/c', 2]]);
  });
  it('caps the number of chips', () => {
    const many = Array.from({ length: 12 }, (_, i) => [t(`g/s/k${i}`), t(`g/s/k${i}`)]).flat();
    expect(plan(many).facets.length).toBe(8);
  });
  it('keeps to the aisle most results are in: «γάλα» is not chocolate', () => {
    const kinds = [
      ...Array(5).fill(t('dairy/milk/uht', 'UHT')), ...Array(3).fill(t('dairy/milk/fresh', 'Fresh')),
      ...Array(9).fill(t('snacks/chocolate', 'Σοκολάτες')), ...Array(9).fill(t('snacks/wafers', 'Γκοφρέτες')),
    ];
    // only the milks match the typed word strongly; the chocolate was found through its text
    const strong = kinds.map((k) => k.key.startsWith('dairy'));
    const p = planTypeFacets(kinds, strong);
    expect(p.facets.map((f) => f.key)).toEqual(['dairy/milk/uht', 'dairy/milk/fresh']);
    expect(p.pool.filter(Boolean).length).toBe(8);
  });
  it('trusts a weak result placed in a real kind of the aisle, not one in a coarse subgroup', () => {
    const kinds = [
      ...Array(6).fill(t('cheese/yellow/light')), ...Array(3).fill(t('cheese/white/feta')), ...Array(4).fill(t('cheese/deli')),
    ];
    const strong = kinds.map((k) => k.key === 'cheese/yellow/light');
    const p = planTypeFacets(kinds, strong);
    expect(p.facets.map((f) => [f.key, f.count])).toEqual([['cheese/yellow/light', 6], ['cheese/white/feta', 3]]);
  });
  it('puts the «other» bucket last, whatever its size', () => {
    const kinds = [...Array(5).fill({ key: 'dairy/milk', label: 'Άλλα γάλατα', other: true }), ...Array(3).fill(t('dairy/milk/uht')), ...Array(2).fill(t('dairy/milk/fresh'))];
    expect(plan(kinds).facets.map((f) => f.key)).toEqual(['dairy/milk/uht', 'dairy/milk/fresh', 'dairy/milk']);
  });
  it('with too few strong results, everything found is used', () => {
    const kinds = [t('a/b/c'), t('a/b/c'), t('a/b/d'), t('a/b/d')];
    expect(planTypeFacets(kinds, [true, false, false, false]).facets.length).toBe(2);
  });
  it('asks nothing when the few real results are in another aisle: «λεμόνια» is not dishwasher soap', () => {
    const kinds = [t('fruit/citrus'), ...Array(5).fill(t('clean/dish/tabs')), ...Array(4).fill(t('clean/dish/liquid'))];
    const p = planTypeFacets(kinds, kinds.map((_, i) => i === 0));
    expect(p.facets).toEqual([]);
    expect(p.pool.every(Boolean)).toBe(true);
  });
});
