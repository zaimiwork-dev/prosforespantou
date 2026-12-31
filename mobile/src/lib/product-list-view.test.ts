import { describe, expect, it } from 'vitest';
import type { ListPrice, ListProduct } from '@shared/product-list';
import { commonWords, listTarget, openTarget, pctOf, scopeProducts, shortName, textMatcher, trailingSize, viewList, type ListFilters } from './product-list-view';

const price = (chain: string, value: number, o: Partial<ListPrice> = {}): ListPrice => ({
  chain, price: value, offer: false, was: null, pct: null, offerId: null, until: null, code: `${chain}-1`, ...o,
});
const prod = (id: string, prices: ListPrice[], o: Partial<ListProduct> = {}): ListProduct => ({
  id, name: `Καφές ${id} 250g`, size: null, image: null, brand: null, type: null, prices, ...o,
});
const NONE: ListFilters = { kind: null, brand: null, onOffer: false, chains: null };
const TYPES = [{ key: 'greek', label: 'Ελληνικός' }, { key: 'filter', label: 'Φίλτρου' }];
const BRANDS = [{ key: 'JACOBS', label: 'Jacobs' }, { key: 'LOUMIDIS', label: 'Λουμίδης' }];

const list = [
  prod('a', [price('ab', 3), price('lidl', 3.5)], { type: 'greek', brand: 'LOUMIDIS' }),
  prod('b', [price('masoutis', 5, { offer: true, was: 7, offerId: 'o1' }), price('ab', 6)], { type: 'filter', brand: 'JACOBS', name: 'Jacobs Φίλτρου 500g' }),
  prod('c', [price('lidl', 2)], { type: 'filter', brand: 'JACOBS', name: 'Jacobs Φίλτρου 250g' }),
  prod('d', [price('ab', 4, { offer: true, pct: 40, offerId: 'o2' })], { type: 'greek', brand: null }),
];

describe('scopeProducts', () => {
  it('keeps only offer prices with «Σε προσφορά», and drops what is left without a price', () => {
    const r = scopeProducts(list, { onOffer: true, chains: null });
    expect(r.map((p) => p.id)).toEqual(['b', 'd']);
    expect(r[0].prices.map((x) => x.chain)).toEqual(['masoutis']);
  });
  it('keeps only the shopper’s stores', () => {
    const r = scopeProducts(list, { onOffer: false, chains: ['lidl'] });
    expect(r.map((p) => p.id)).toEqual(['a', 'c']);
    expect(r[0].prices).toEqual([list[0].prices[1]]);
  });
});

describe('viewList', () => {
  it('counts kinds over the scope and brands over the chosen kind', () => {
    const v = viewList(list, TYPES, BRANDS, { ...NONE, kind: 'filter' }, 'relevance');
    expect(v.kinds).toEqual([{ key: 'greek', label: 'Ελληνικός', count: 2 }, { key: 'filter', label: 'Φίλτρου', count: 2 }]);
    // One brand only in «Φίλτρου»: no brand row.
    expect(v.brands).toEqual([]);
    expect(v.products.map((p) => p.id)).toEqual(['b', 'c']);
  });
  it('keeps a chosen chip that the other filters emptied, so it can be turned off', () => {
    const v = viewList(list, TYPES, BRANDS, { ...NONE, brand: 'LOUMIDIS', onOffer: true }, 'relevance');
    expect(v.brands.find((b) => b.key === 'LOUMIDIS')?.count).toBe(0);
    expect(v.products).toEqual([]);
  });
  it('no kind row with fewer than two kinds', () => {
    expect(viewList(list, [TYPES[0]], BRANDS, NONE, 'relevance').kinds).toEqual([]);
  });
  it('sorts by the shown price, the discount and the price per kilo', () => {
    expect(viewList(list, TYPES, BRANDS, NONE, 'cheapest').products.map((p) => p.id)).toEqual(['c', 'a', 'd', 'b']);
    expect(viewList(list, TYPES, BRANDS, NONE, 'discount').products.map((p) => p.id)).toEqual(['d', 'b', 'c', 'a']);
    const unit = viewList(list, TYPES, BRANDS, NONE, 'unit');
    expect(unit.unit).toBe('κιλό');
    // b: 5 € / 500 g = 10 €/kg; c: 2 € / 250 g = 8 €/kg; a: 12; d: 16.
    expect(unit.products.map((p) => p.id)).toEqual(['c', 'b', 'a', 'd']);
  });
});

describe('card actions', () => {
  it('the discount belongs to an offer only', () => {
    expect(pctOf(price('ab', 5, { offer: true, was: 10 }))).toBe(50);
    expect(pctOf(price('ab', 5, { was: 10 }))).toBe(0);
  });
  it('«+» adds the offer by id, a shelf price by the store item', () => {
    expect(listTarget(list[1])).toEqual({ kind: 'offer', price: list[1].prices[0] });
    expect(listTarget(list[0])).toEqual({ kind: 'shelf', price: list[0].prices[0] });
    expect(listTarget(prod('x', [price('ab', 1, { code: null })]))).toBeNull();
  });
  it('a tap opens the shown store, else another store, else the offer', () => {
    expect(openTarget(list[0])).toEqual({ chain: 'ab', code: 'ab-1' });
    expect(openTarget(prod('x', [price('ab', 1, { code: null }), price('lidl', 2)]))).toEqual({ chain: 'lidl', code: 'lidl-1' });
    expect(openTarget(prod('x', [price('ab', 1, { code: null, offer: true, offerId: 'o9' })]))).toEqual({ offerId: 'o9' });
  });
});

describe('shortName', () => {
  it('drops the searched word and the size the card shows below', () => {
    expect(shortName('JACOBS Καφές Φίλτρου Καραμέλα 250g', '250 g', 'καφές')).toBe('JACOBS Φίλτρου Καραμέλα');
    expect(shortName('Lavazza Καφές Espresso Oro 2x250gr', '500 g', 'καφές')).toBe('Lavazza Espresso Oro');
    expect(shortName('Skip Υγρό Απορρυπαντικό Πλυντηρίου Ρούχων 48μεζ 2,1lt', '2,1lt', 'απορρυπαντικό')).toBe('Skip Υγρό Πλυντηρίου Ρούχων 48μεζ');
  });
  it('keeps the first word, longer words and short names', () => {
    expect(shortName('Καφές φίλτρου ποικιλία', null, 'καφές')).toBe('Καφές φίλτρου ποικιλία');
    expect(shortName('Γάλα Σοκολάτα Γάλακτος 100g', '100 g', 'γάλα')).toBe('Γάλα Σοκολάτα Γάλακτος');
    expect(shortName('Bravo Καφές', null, 'καφές')).toBe('Bravo Καφές');
    expect(shortName('Nescafe Καφετιέρα Φίλτρου', null, 'καφές')).toBe('Nescafe Καφετιέρα Φίλτρου');
  });
  it('never loses what the product does not contain, or which make it is', () => {
    expect(shortName('Barilla Σπαγγέτι No.5 Χωρίς Γλουτένη 400gr', null, 'μακαρόνια χωρίς γλουτένη')).toBe('Barilla Σπαγγέτι No.5 Χωρίς Γλουτένη 400gr');
    expect(shortName('Barilla Σπαγγέτι No.5 Χωρίς Γλουτένη 400gr', '400 g', 'σπαγγέτι χωρίς γλουτένη')).toBe('Barilla No.5 Χωρίς Γλουτένη');
    expect(shortName('ΔΕΛΤΑ Γάλα Χωρίς Λακτόζη 1lt', '1 lt', 'γάλα χωρίς λακτόζη')).toBe('ΔΕΛΤΑ Χωρίς Λακτόζη');
    expect(shortName('ARLA Protein Ρόφημα Γάλακτος Χωρίς Προσθήκη Ζάχαρης 482ml', '482 ml', 'χωρίς ζάχαρη')).toBe('ARLA Protein Ρόφημα Γάλακτος Χωρίς Προσθήκη Ζάχαρης');
    expect(shortName('Barilla Σπαγγέτι Ολικής Άλεσης 500g', '500 g', 'σπαγγέτι ολικής')).toBe('Barilla Ολικής Άλεσης');
    // Nor when every card of the list shares it.
    expect(shortName('Misko Πέννες Χωρίς Γλουτένη', null, null, new Set(['χωρισ', 'γλουτενη', 'πεννεσ']))).toBe('Misko Χωρίς Γλουτένη');
  });
  it('without a search only the size goes', () => {
    expect(shortName('Μπισκότα 200g', '200 g', null)).toBe('Μπισκότα 200g');
    expect(shortName('Παπαδοπούλου Μπισκότα Πτι Μπερ 225g', '225 g', '')).toBe('Παπαδοπούλου Μπισκότα Πτι Μπερ');
  });
});

describe('commonWords', () => {
  it('finds what most names share, never a first word or a number', () => {
    const names = [
      'Skip Υγρό Απορρυπαντικό Πλυντηρίου Ρούχων Spring Fresh',
      'Neomat Απορρυπαντικό Πλυντηρίου Ρούχων Total 3+1',
      'Dixan Τζελ Πλυντηρίου Ρούχων 44μεζ',
      'Ariel Απορρυπαντικό Πλυντηρίου Ρούχων Alpine',
      'Fairy Υγρό Πιάτων Λεμόνι',
    ].map((name) => ({ name }));
    const common = commonWords(names);
    expect([...common].sort()).toEqual(['απορρυπαντικο', 'πλυντηριου', 'ρουχων']);
    expect(shortName(names[1].name, null, 'απορρυπαντικό', common)).toBe('Neomat Total 3+1');
    expect(shortName(names[4].name, null, 'απορρυπαντικό', common)).toBe('Fairy Υγρό Πιάτων Λεμόνι');
  });
  it('needs at least three names', () => {
    expect(commonWords([{ name: 'A Καφές' }, { name: 'B Καφές' }]).size).toBe(0);
  });
});

describe('trailingSize', () => {
  it('reads the size at the end of a name', () => {
    expect(trailingSize('Jacobs Καφές Cappucino Original 92,8gr')).toBe('92,8gr');
    expect(trailingSize('Lavazza Oro 2x250gr')).toBe('2x250gr');
    expect(trailingSize('Καφές φίλτρου ποικιλία')).toBeNull();
  });
});

describe('textMatcher («Αναζήτηση εδώ»)', () => {
  const shelf = [
    prod('a', [price('ab', 1)], { name: 'Λουμίδης Παπαγάλος Ελληνικός Καφές 194g', brand: 'LOUMIDIS' }),
    prod('b', [price('ab', 1)], { name: 'Jacobs Καφές Φίλτρου Εκλεκτός 250γρ', brand: 'JACOBS' }),
    prod('c', [price('ab', 1)], { name: 'Nescafé Classic Στιγμιαίος 100g' }),
  ];
  const ids = (text: string) => shelf.filter(textMatcher(text, BRANDS) ?? (() => true)).map((p) => p.id);
  it('matches word starts, accents and case aside, any ending', () => {
    expect(ids('φιλτρου')).toEqual(['b']);
    expect(ids('ΕΛΛΗΝΙΚΟ')).toEqual(['a']);
    expect(ids('στιγμιαιου')).toEqual(['c']);
    expect(ids('nescafe')).toEqual(['c']);
  });
  it('needs every word, and finds the brand by its label', () => {
    expect(ids('καφές φίλτρου')).toEqual(['b']);
    expect(ids('λουμίδης')).toEqual(['a']);
    expect(ids('jacobs ελληνικός')).toEqual([]);
  });
  it('does not match inside a word, and is off when empty', () => {
    expect(ids('αφες')).toEqual([]);
    expect(textMatcher('  ')).toBeNull();
  });
  it('filters before the chips are counted', () => {
    const v = viewList(list, TYPES, BRANDS, { ...NONE, text: 'jacobs' }, 'relevance');
    expect(v.products.map((p) => p.id)).toEqual(['b', 'c']);
    expect(v.kinds).toEqual([{ key: 'filter', label: 'Φίλτρου', count: 2 }]);
  });
});
