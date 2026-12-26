import { describe, expect, it } from 'vitest';
import { shelfNames } from './galaxias-names.mjs';

// The database, as far as shelfNames asks it: barcode → product, product → the other stores' names.
const asked: string[][] = [];
const db = (others: Record<string, string[]>) => ({
  $queryRawUnsafe: async (sql: string, keys: string[]) => {
    if (/chain_product_mappings/.test(sql)) return keys.flatMap((id) => (others[id] ?? []).map((name) => ({ id, name })));
    asked.push(keys);
    return keys.filter((b) => others[b]).map((barcode) => ({ barcode, id: barcode }));
  },
});
const item = (sku: string, name: string, extra = {}) => ({ sku, name, ...extra });

describe('shelfNames', () => {
  it('asks the other stores about a cut-off name too, not only about «6x70ΓΡ»', async () => {
    const products = [
      item('1', 'ΤΖΑΜΙΩΝ CRYSTAL ICE  ΑΝΤ/ΚΟ 750'),
      item('2', 'KNORR NOODLES 11x70ΓΡ'),
      item('3', 'ΑΝΤΛΙΑ ΚΡΕΜΟΣΑΠΟΥΝΟ 250Μ'),
      item('4', 'ΓΑΛΑ ΦΡΕΣΚΟ 1LT'),
      item('5', 'ΣΑΜΠΟΥΑΝ ΝΕΟ 400'),
    ];
    const nameOf = await shelfNames(db({
      1: ['Crystal Ice Καθαριστικό Τζαμιών Αντ/κό 750ml'],
      2: ['Knorr Noodles 70γρ'],
      3: ['Κρεμοσάπουνο Αντλία 250ml'],
      5: ['Σαμπουάν Νέο 300ml'],
    }), products);
    expect(products.map(nameOf)).toEqual([
      'ΤΖΑΜΙΩΝ CRYSTAL ICE ΑΝΤ/ΚΟ 750ML',
      'KNORR NOODLES 70ΓΡ',
      'ΑΝΤΛΙΑ ΚΡΕΜΟΣΑΠΟΥΝΟ 250ML',
      'ΓΑΛΑ ΦΡΕΣΚΟ 1LT',
      'ΣΑΜΠΟΥΑΝ ΝΕΟ 400', // the others say 300: nothing is written
    ]);
    expect(asked).toEqual([['1', '2', '3', '5']]); // a whole name costs no question
  });
});

describe('a size the shop itself contradicts', () => {
  const priced = (sku: string, name: string, price: number, perUnit: number, unit: string) =>
    item(sku, name, { cost_per_unit: perUnit, unit_measurement: unit, price_range: { minimum_price: { regular_price: { value: price } } } });

  it('asks the other stores, though the name looks whole', async () => {
    asked.length = 0;
    const products = [
      priced('1', 'COLOR SENSATION 3 ΚΑΣΤΑΝΟ ΣΚΟΥΡΟ 60ML', 7.19, 179.75, 'Λίτρο'),
      priced('2', 'LIBRESSE P/L NORMAL', 3.04, 0.095, 'Τεμάχιο'),
      priced('3', 'ΡΥΖΙ ΚΑΡΟΛΙΝΑ 500ΓΡ', 1.5, 3, 'Κιλό'),
    ];
    const nameOf = await shelfNames(db({ 1: ['Color Sensation 3.0 40ml'], 2: ['Libresse Σερβιετάκια 32τεμ'] }), products);
    expect(products.map(nameOf)).toEqual(['COLOR SENSATION 3 ΚΑΣΤΑΝΟ ΣΚΟΥΡΟ 40ml', 'LIBRESSE P/L NORMAL 32ΤΕΜ.', 'ΡΥΖΙ ΚΑΡΟΛΙΝΑ 500ΓΡ']);
    expect(asked).toEqual([['1', '2']]);
  });
});
