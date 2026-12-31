import { describe, expect, it } from 'vitest';
import { assignBrands, brandKey, orderList, storePrices, withoutMakerNote, type ListProduct } from './product-list';

describe('withoutMakerNote (persona test r9)', () => {
  it.each([
    ['NO BRAND Bond London Dry Τζιν 700ml', 'Bond London Dry Τζιν 700ml'],
    ['MR GRAND ΙΔΙΩΤΙΚΗ ΕΤΙΚΕΤΑ MrGrand Fish Sticks 450γρ', 'MrGrand Fish Sticks 450γρ'],
    ['MR GRAND ΙΔΙΩΤΙΚΗ ΕΤΙΚΕΤΑ Fish Sticks 450γρ', 'MR GRAND Fish Sticks 450γρ'],
    ['Γάλα ΔΕΛΤΑ 1lt', 'Γάλα ΔΕΛΤΑ 1lt'],
  ])('%s → %s', (raw, shown) => { expect(withoutMakerNote(raw)).toBe(shown); });
});

describe('brandKey', () => {
  it('one key for the spellings the stores use', () => {
    expect(brandKey('ΟΛΥΜΠΟΣ')).toBe(brandKey('Ολυμπος'));
    expect(brandKey('Όλυμπος')).toBe(brandKey('ΟΛΥΜΠΟΣ'));
    expect(brandKey('ΝΟΥΝΟΥ')).toBe(brandKey('NOYNOY'));
    expect(brandKey('L΄OR')).toBe(brandKey("L'OR"));
    expect(brandKey("L'OR")).toBe(brandKey('LOR'));
    expect(brandKey('Starbucks')).toBe(brandKey('STARBUCKS'));
    expect(brandKey('Λουμίδης')).toBe(brandKey('ΛΟΥΜΙΔΗΣ'));
  });
  it('drops «ΙΔΙΩΤΙΚΗ ΕΤΙΚΕΤΑ» (own label)', () => {
    expect(brandKey('MR GRAND ΙΔΙΩΤΙΚΗ ΕΤΙΚΕΤΑ')).toBe(brandKey('MR GRAND'));
  });
  it('no brand', () => {
    expect(brandKey(null)).toBeNull();
    expect(brandKey('  ')).toBeNull();
    expect(brandKey('NO BRAND')).toBeNull();
    expect(brandKey('Χωρίς μάρκα')).toBeNull();
  });
  it('different brands stay apart', () => {
    expect(brandKey('Jacobs')).not.toBe(brandKey('Lavazza'));
    expect(brandKey('ΔΕΛΤΑ')).not.toBe(brandKey('ΔΩΔΩΝΗ'));
  });
});

describe('assignBrands', () => {
  it('labels from the pack when the file has capitals only, and shows a real apostrophe', () => {
    const { brands } = assignBrands([
      { name: 'JACOBS Εκλεκτός 250g', brand: 'JACOBS' },
      { name: 'Jacobs Καφές Φίλτρου 500g', brand: 'JACOBS' },
      { name: 'L΄OR Espresso Κάψουλες', brand: 'L΄OR' },
      { name: 'LOR Espresso Forza', brand: 'LOR' },
      { name: 'LOR Espresso Lungo', brand: 'LOR' },
      { name: 'MrGrand Υγρό Πιάτων', brand: 'MR GRAND ΙΔΙΩΤΙΚΗ ΕΤΙΚΕΤΑ' },
    ]);
    const label = Object.fromEntries(brands.map((b) => [b.key, b.label]));
    expect(label[brandKey('JACOBS')!]).toBe('Jacobs');
    expect(label[brandKey('LOR')!]).toBe('L’OR');
    expect(label[brandKey('MR GRAND')!]).toBe('MR GRAND');
  });
  it('one brand whatever the spacing', () => {
    const { keys, brands } = assignBrands([
      { name: 'Coffeeway Espresso', brand: 'Coffeeway' },
      { name: 'Coffeeway Φίλτρου', brand: 'COFFEEWAY' },
      { name: 'COFFEE WAY Ελληνικός', brand: 'COFFEE WAY' },
    ]);
    expect(new Set(keys).size).toBe(1);
    expect(brands).toEqual([{ key: keys[0], label: 'Coffeeway' }]);
  });
  it('merges a longer name of a brand in the list into it, and labels with small letters', () => {
    const { keys, brands } = assignBrands([
      { name: 'Starbucks Caffe Verona', brand: 'STARBUCKS' },
      { name: 'Starbucks Pike Place', brand: 'Starbucks' },
      { name: 'Κάψουλες Starbucks', brand: 'STARBUCKS ΚΑΦΕΔΕΣ' },
      { name: 'Λουμίδης Παπαγάλος 194g', brand: 'ΛΟΥΜΙΔΗΣ' },
      { name: 'Λουμίδης Έκαστος', brand: 'Λουμίδης' },
    ]);
    expect(new Set(keys.slice(0, 3)).size).toBe(1);
    expect(keys[3]).toBe(keys[4]);
    expect(brands.map((b) => b.label)).toEqual(['Starbucks', 'Λουμίδης']);
  });
  it('a product with no brand on file takes a brand of the list from its first words', () => {
    const { keys, brands } = assignBrands([
      { name: 'JACOBS Εκλεκτός 250g', brand: 'JACOBS' },
      { name: 'Jacobs Καφές Αλεσμένος Espresso 250gr', brand: null },
      { name: 'Μερακλής Ελληνικός Καφές 96gr', brand: null },
      { name: 'Καφές Jacobs στιγμιαίος', brand: null },
    ]);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).toBeNull();
    // Only the first words: «Καφές Jacobs» is not guessed.
    expect(keys[3]).toBeNull();
    // The pack's own spelling labels it.
    expect(brands).toEqual([{ key: keys[0], label: 'Jacobs' }]);
  });
  it('biggest brand first', () => {
    const { brands } = assignBrands([
      { name: 'a', brand: 'Lavazza' },
      { name: 'b', brand: 'Nescafe' },
      { name: 'c', brand: 'NESCAFE' },
    ]);
    expect(brands.map((b) => b.label)).toEqual(['Nescafe', 'Lavazza']);
  });
});

describe('storePrices', () => {
  const offer = { productId: 'p1', chain: 'ab', price: 2, was: 3, pct: null, offerId: 'o1', until: '2026-12-20T00:00:00.000Z', code: 'A1' };
  it('an offer beats the same store\'s shelf price; cheapest first', () => {
    const m = storePrices([offer], [
      { productId: 'p1', chain: 'ab', price: 3, code: 'A1' },
      { productId: 'p1', chain: 'lidl', price: 1.8, code: null },
    ], new Map([['p1#lidl', 'L9']]));
    const p = m.get('p1')!;
    expect(p.map((x) => [x.chain, x.price, x.offer])).toEqual([['lidl', 1.8, false], ['ab', 2, true]]);
    expect(p[0].code).toBe('L9');
    expect(p[1]).toMatchObject({ was: 3, pct: 33, offerId: 'o1', until: '2026-12-20T00:00:00.000Z' });
  });
  it('the cheaper of two offers in one store; no zero prices; a was-price under the price is dropped', () => {
    const m = storePrices([
      offer,
      { ...offer, offerId: 'o2', price: 1.5, was: 1.2 },
      { ...offer, productId: 'p2', offerId: 'o3', price: 0 },
    ], []);
    expect(m.get('p1')).toHaveLength(1);
    expect(m.get('p1')![0]).toMatchObject({ offerId: 'o2', price: 1.5, was: null, pct: null });
    expect(m.has('p2')).toBe(false);
  });
});

describe('orderList', () => {
  const prod = (id: string, prices: [string, number, boolean][], image: string | null = 'x'): ListProduct => ({
    id, name: id, size: null, image, brand: null, type: null,
    prices: prices.map(([chain, price, offer]) => ({ chain, price, offer, was: null, pct: null, offerId: null, until: null, code: null })),
  });
  it('match first, then more stores, then on offer, then with a photo, then cheapest', () => {
    const rows = [
      { score: 1, product: prod('one-store', [['ab', 1, true]]) },
      { score: 1, product: prod('three-stores', [['ab', 3, false], ['lidl', 4, false], ['sklavenitis', 5, false]]) },
      { score: 2, product: prod('best-match', [['ab', 9, false]]) },
      { score: 1, product: prod('one-store-plain', [['ab', 0.5, false]]) },
      { score: 1, product: prod('one-store-no-photo', [['ab', 0.4, true]], null) },
    ];
    expect(orderList(rows).map((r) => r.product.id)).toEqual(['best-match', 'three-stores', 'one-store', 'one-store-no-photo', 'one-store-plain']);
  });
});
