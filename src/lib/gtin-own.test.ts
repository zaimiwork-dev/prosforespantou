import { describe, expect, it } from 'vitest';
import { planOwnGtins } from './gtin-own';

const PICANTE = '5201066012852';
const record = (id: string, name: string, more = {}) => ({ id, name, barcode: null, mergedIntoId: null, ...more });
const item = (chain: string, code: string, productId: string, itemName: string, via = 'catalog') => ({ chain, code, productId, itemName, via });

describe('planOwnGtins: a record takes the barcode its own item is proven to have', () => {
  it('gives it to the record made from the item', () => {
    const { own } = planOwnGtins({
      itemGtins: [{ chain: 'sklavenitis', code: '1', barcode: PICANTE }],
      mappings: [item('sklavenitis', '1', 'a', 'KYKNOS Σάλτσα Πικάντικη 350g')],
      products: [record('a', 'KYKNOS Σάλτσα Πικάντικη 350g')],
    });
    expect(own).toEqual([{ productId: 'a', barcode: PICANTE, chain: 'sklavenitis', code: '1', name: 'KYKNOS Σάλτσα Πικάντικη 350g' }]);
  });
  // My Market's sauce was filed by its name on «Με Φέτα & Ρίγανη», with two other
  // sauces; ΑΒ made a record of its own from the same one.
  it('prefers that record to one an item was only guessed onto, however many items it has', () => {
    const { own } = planOwnGtins({
      itemGtins: [{ chain: 'mymarket', code: '9', barcode: PICANTE }, { chain: 'ab', code: '7', barcode: PICANTE }],
      mappings: [
        item('mymarket', '9', 'feta', 'Kyknos Σάλτσα Τομάτας Πικάντικη 350gr', 'cache'),
        item('mymarket', '10', 'feta', 'Kyknos Σάλτσα Τομάτας Με Φέτα 350gr', 'cache'),
        item('mymarket', '11', 'feta', 'Kyknos Σάλτσα Τομάτας Βασιλικός 350gr', 'cache'),
        item('ab', '7', 'own', 'ΚΥΚΝΟΣ Σάλτσα Τομάτας Πικάντικη 350g'),
      ],
      products: [record('feta', 'Κύκνος Σάλτσα Τομάτας Με Φέτα & Ρίγανη 350g'), record('own', 'ΚΥΚΝΟΣ Σάλτσα Τομάτας Πικάντικη 350g')],
    });
    expect(own.map((o) => o.productId)).toEqual(['own']);
  });
  it('gives a guessed record nothing when the names do not say the same', () => {
    const input = (name: string) => ({
      itemGtins: [{ chain: 'mymarket', code: '9', barcode: PICANTE }],
      mappings: [item('mymarket', '9', 'x', 'Kyknos Σάλτσα Τομάτας Πικάντικη 350gr', 'cache')],
      products: [record('x', name)],
    });
    expect(planOwnGtins(input('Κύκνος Σάλτσα Τομάτας Με Φέτα & Ρίγανη 350g'))).toMatchObject({ own: [], skipped: { wording: 1 } });
    expect(planOwnGtins(input('Kyknos Σάλτσα Τομάτας Πικάντικη 350g')).own).toHaveLength(1);
  });
  it('leaves what is taken, doubtful, merged away or not universal', () => {
    const plan = (over: Record<string, unknown>) => planOwnGtins({
      itemGtins: [{ chain: 'ab', code: '1', barcode: PICANTE }],
      mappings: [item('ab', '1', 'a', 'ΚΥΚΝΟΣ Σάλτσα 350g')],
      products: [record('a', 'ΚΥΚΝΟΣ Σάλτσα 350g')],
      ...over,
    }).own;
    expect(plan({})).toHaveLength(1);
    expect(plan({ products: [record('a', 'ΚΥΚΝΟΣ Σάλτσα 350g'), record('b', 'Κύκνος', { barcode: PICANTE })] })).toEqual([]);
    expect(plan({ aliases: [{ barcode: PICANTE }] })).toEqual([]);
    expect(plan({ products: [record('a', 'ΚΥΚΝΟΣ Σάλτσα 350g', { mergedIntoId: 'b' })] })).toEqual([]);
    expect(plan({ products: [record('a', 'ΚΥΚΝΟΣ Σάλτσα 350g', { barcode: '5201066150004' })] })).toEqual([]);
    expect(plan({ itemGtins: [{ chain: 'ab', code: '1', barcode: '2201066012852' }] })).toEqual([]); // the store's own code
    expect(plan({ itemGtins: [{ chain: 'ab', code: '1', barcode: PICANTE }, { chain: 'ab', code: '1', barcode: '5201066150004' }] })).toEqual([]);
  });
  it('gives a barcode to one record only', () => {
    const { own } = planOwnGtins({
      itemGtins: [{ chain: 'ab', code: '1', barcode: PICANTE }, { chain: 'bazaar', code: '2', barcode: PICANTE }],
      mappings: [item('ab', '1', 'a', 'Σάλτσα 350g'), item('bazaar', '2', 'b', 'Σάλτσα 350g'), item('masoutis', '3', 'b', 'Σάλτσα 350g', 'inferred')],
      products: [record('a', 'Σάλτσα 350g'), record('b', 'Σάλτσα 350g')],
    });
    expect(own.map((o) => o.productId)).toEqual(['b']); // the one more stores are on
  });
});

describe('one number in two spellings (2026-12-25)', () => {
  const made = (barcodes: string[]) => ({
    itemGtins: barcodes.map((barcode) => ({ chain: 'masoutis', code: '1', barcode })),
    mappings: [item('masoutis', '1', 'own', 'Coca-Cola Zero 330ml')],
  });
  it('makes no twin of a record that has the number in the other spelling', () => {
    expect(planOwnGtins({ ...made(['0000054492387']), products: [record('own', 'Coca-Cola Zero 330ml'), record('gtin', 'Coca-Cola Zero 330ml', { barcode: '54492387' })] }).own).toEqual([]);
    expect(planOwnGtins({ ...made(['070177050610']), products: [record('own', 'Coca-Cola Zero 330ml')], aliases: [{ barcode: '0070177050610' }] }).own).toEqual([]);
  });
  it('takes both spellings on one item for one barcode, and gives the agreed one', () => {
    expect(planOwnGtins({ ...made(['070177050610', '0070177050610']), products: [record('own', 'Coca-Cola Zero 330ml')] }).own).toMatchObject([{ productId: 'own', barcode: '0070177050610' }]);
    expect(planOwnGtins({ ...made(['0000054492387']), products: [record('own', 'Coca-Cola Zero 330ml')] }).own).toMatchObject([{ barcode: '54492387' }]);
  });
  it('gives no record a private code, padded or not', () => {
    expect(planOwnGtins({ ...made(['0000021011337']), products: [record('own', 'Τυρί κομμένο')] }).own).toEqual([]);
  });
});
