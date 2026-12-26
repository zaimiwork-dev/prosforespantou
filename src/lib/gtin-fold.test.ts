import { describe, expect, it } from 'vitest';
import { betterName, planGtinFolds, type FoldMapping, type FoldProduct } from './gtin-fold.ts';

const FANTA = '5449000345172';
const NIVEA = '4006000229591';

const products: FoldProduct[] = [
  { id: 'gtin-fanta', name: 'FANTA Πορτοκαλάδα 4x500ml', barcode: FANTA, mergedIntoId: null },
  { id: 'masoutis-fanta', name: 'Fanta Πορτοκάλι 4x500ml.', barcode: null, mergedIntoId: null },
  { id: 'gtin-nivea', name: 'NIVEA Κρέμα Χεριών 75ml', barcode: NIVEA, mergedIntoId: null },
];

const plan = (over: Partial<Parameters<typeof planGtinFolds>[0]> = {}) => planGtinFolds({
  itemGtins: [{ chain: 'masoutis', code: 'M1', barcode: FANTA }],
  mappings: [
    { chain: 'galaxias', code: 'G1', productId: 'gtin-fanta', itemName: 'FANTA ΠΟΡΤΟΚΑΛΑΔΑ 4Χ500ML' },
    { chain: 'masoutis', code: 'M1', productId: 'masoutis-fanta', itemName: 'Fanta Πορτοκάλι 4x500ml.' },
  ],
  products,
  differentWith: new Map(),
  ...over,
});

describe('planGtinFolds', () => {
  it('moves a store item onto the Product carrying its GTIN and hides the emptied record', () => {
    const p = plan();
    expect(p.folds).toEqual([expect.objectContaining({ chain: 'masoutis', code: 'M1', from: 'masoutis-fanta', to: 'gtin-fanta', gtin: FANTA })]);
    expect(p.shells).toEqual([{ id: 'masoutis-fanta', into: 'gtin-fanta' }]);
  });

  it('keeps a record that still has another store item on it', () => {
    const p = plan({
      mappings: [
        { chain: 'masoutis', code: 'M1', productId: 'masoutis-fanta', itemName: 'Fanta Πορτοκάλι 4x500ml.' },
        { chain: 'ab', code: 'A9', productId: 'masoutis-fanta', itemName: 'FANTA Πορτοκαλάδα 4x500ml' },
      ],
    });
    expect(p.folds).toHaveLength(1);
    expect(p.shells).toEqual([]);
  });

  it('does nothing for an item already on its GTIN Product', () => {
    const p = plan({ itemGtins: [{ chain: 'galaxias', code: 'G1', barcode: FANTA }] });
    expect(p.folds).toEqual([]);
  });

  it('ignores in-store codes and skips items with several GTINs or no GTIN Product', () => {
    expect(plan({ itemGtins: [{ chain: 'masoutis', code: 'M1', barcode: '2101368000003' }] }).folds).toEqual([]);
    const several = plan({ itemGtins: [{ chain: 'masoutis', code: 'M1', barcode: FANTA }, { chain: 'masoutis', code: 'M1', barcode: NIVEA }] });
    expect(several.folds).toEqual([]);
    expect(several.skipped.severalGtins).toBe(1);
    const none = plan({ itemGtins: [{ chain: 'masoutis', code: 'M1', barcode: '5201005001466' }] });
    expect(none.skipped.noTarget).toBe(1);
  });

  it('lets a proven barcode undo an old name guess onto another product, never hiding that product', () => {
    const PEACH = '5200119511212';
    const APRICOT = '5200119511885';
    const jam: FoldProduct[] = [
      { id: 'apricot', name: 'Evlogia Μαρμελάδα Βερίκοκο 280γρ.', barcode: APRICOT, mergedIntoId: null },
      { id: 'peach', name: 'Evlogia Μαρμελάδα Ροδάκινο 280gr', barcode: PEACH, mergedIntoId: null },
    ];
    const mappings: FoldMapping[] = [{ chain: 'mymarket', code: 'J1', productId: 'apricot', itemName: 'Evlogia Μαρμελάδα Ροδάκινο 280gr', via: 'cache' }];
    const itemGtins = [{ chain: 'mymarket', code: 'J1', barcode: PEACH }];
    const p = planGtinFolds({ itemGtins, mappings, products: jam, differentWith: new Map(), provenItems: new Set(['mymarket#J1']) });
    expect(p.folds).toEqual([expect.objectContaining({ from: 'apricot', to: 'peach', corrected: true })]);
    expect(p.shells).toEqual([]);
    // Deduced barcode, or a mapping that is not a name guess: left for a person.
    expect(planGtinFolds({ itemGtins, mappings, products: jam, differentWith: new Map(), provenItems: new Set() }).skipped.conflict).toBe(1);
    expect(planGtinFolds({ itemGtins, mappings: [{ ...mappings[0], via: 'catalog' }], products: jam, differentWith: new Map(), provenItems: new Set(['mymarket#J1']) }).skipped.conflict).toBe(1);
  });

  it('moves an item whose several GTINs all name one Product (an alias)', () => {
    const other = '5449000000996'; // Fanta in another pack design
    const p = plan({
      itemGtins: [{ chain: 'masoutis', code: 'M1', barcode: FANTA }, { chain: 'masoutis', code: 'M1', barcode: other }],
      aliases: [{ barcode: other, productId: 'gtin-fanta' }],
    });
    expect(p.folds).toEqual([expect.objectContaining({ code: 'M1', to: 'gtin-fanta', gtin: FANTA })]);
  });

  it('leaves a record that carries another universal GTIN for a person', () => {
    const p = plan({ products: products.map((x) => (x.id === 'masoutis-fanta' ? { ...x, barcode: NIVEA } : x)) });
    expect(p.folds).toEqual([]);
    expect(p.skipped.conflict).toBe(1);
  });

  it('holds back different net sizes (a multipack can carry its unit barcode)', () => {
    const mappings: FoldMapping[] = [{ chain: 'masoutis', code: 'M1', productId: 'masoutis-fanta', itemName: 'Fanta Πορτοκάλι 1,5lt' }];
    const p = plan({ mappings });
    expect(p.folds).toEqual([]);
    expect(p.skipped.size).toBe(1);
  });

  it('never folds over a «different» decision against an item already on the GTIN Product', () => {
    const p = plan({ differentWith: new Map([['masoutis#M1', new Set(['galaxias#G1'])]]) });
    expect(p.folds).toEqual([]);
    expect(p.skipped.verdict).toBe(1);
  });

  it('skips a barcode carried by more than three of one store\'s items', () => {
    const codes = ['M1', 'M2', 'M3', 'M4'];
    const p = plan({ itemGtins: codes.map((code) => ({ chain: 'masoutis', code, barcode: FANTA })) });
    expect(p.folds).toEqual([]);
    expect(p.skipped.crowded).toBe(1);
  });
});

describe('betterName', () => {
  it('replaces a name written in capitals with a store\'s normal wording, AB/My Market first', () => {
    expect(betterName('ΜΙΝΕΡΒΑ ΗΛΙΕΛΑΙΟ 1L', [
      { chain: 'masoutis', name: 'Μινέρβα Ηλιέλαιο 1lt.' },
      { chain: 'mymarket', name: 'Minerva Ηλιέλαιο 1lt' },
    ])).toBe('Minerva Ηλιέλαιο 1lt');
    expect(betterName('ΜΙΝΕΡΒΑ ΗΛΙΕΛΑΙΟ 1L', [{ chain: 'masoutis', name: 'Μινέρβα Ηλιέλαιο 1lt.' }])).toBe('Μινέρβα Ηλιέλαιο 1lt');
  });

  it('keeps a normal name, and keeps capitals when every candidate shouts too', () => {
    expect(betterName('AGRINO Ρύζι Καστανό 500g', [{ chain: 'mymarket', name: 'Agrino Ρύζι Καστανό 500gr' }])).toBeNull();
    expect(betterName('ΜΙΝΕΡΒΑ ΗΛΙΕΛΑΙΟ 1L', [{ chain: 'ab', name: 'MINERVA ΗΛΙΕΛΑΙΟ 1L' }])).toBeNull();
  });
});

describe('betterName keeps the brand and the size (12-06 first pass)', () => {
  it('keeps capitals rather than drop the brand', () => {
    expect(betterName('ΠΑΥΛΙΔΗΣ ΣΟΚΟΛΑΤΑ ΓΕΜ. ΦΡΑΟΥΛΑ 100ΓΡ', [{ chain: 'mymarket', name: 'Σοκολάτα Γάλακτος Φράουλα 100gr' }])).toBeNull();
    expect(betterName('LOR ΚΑΦΕΣ PUMPKIN SPICE CAPS 10ΤΕΜ', [{ chain: 'ab', name: 'Κάψουλες Καφέ Espresso Pumpkin Spice 10x5.2g' }])).toBeNull();
  });

  it('never takes a wording of another size', () => {
    expect(betterName('ΟΙΚ. ΣΤΕΡΓΙΟΥ ΚΡΟΥΑΣΑΝ ΠΡΑΛΙΝΑ 105ΓΡ', [{ chain: 'ab', name: 'ΣΤΕΡΓΙΟΥ Κρουασάν Πραλίνα 300g' }])).toBeNull();
  });

  it('accepts the brand in the other alphabet or spelling', () => {
    expect(betterName('ΑΜΙΤΑ ΡΟΔΑΚΙΝΟ 250ML', [{ chain: 'ab', name: 'Amita Χυμός Ροδάκινο Νέκταρ 250ml' }])).toBe('Amita Χυμός Ροδάκινο Νέκταρ 250ml');
    expect(betterName('LAYS CHIPS ΑΛΑΤΙ & ΞΥΔΙ 120ΓΡ', [{ chain: 'mymarket', name: "Lay's Γεύση Αλάτι Ξύδι 120gr" }])).toBe("Lay's Γεύση Αλάτι Ξύδι 120gr");
  });

  it('checks the record\'s brand when it has one', () => {
    expect(betterName('ΣΝΙΤΣΕΛ ΚΟΤΟΠ.MIMIKOS 470ΓΡ', [{ chain: 'mymarket', name: 'Mimikos Σνίτσελ Κοτόπουλο Ελληνικό Νωπό 470gr' }], 'MIMIKOS'))
      .toBe('Mimikos Σνίτσελ Κοτόπουλο Ελληνικό Νωπό 470gr');
  });
});

// The same barcode stands with and without its leading zeros (2026-12-25).
describe('one number in two spellings', () => {
  const [EAN8, PADDED] = ['54492387', '0000054492387'];
  const [US12, US13] = ['070177050610', '0070177050610'];
  const COLA = 'Coca-Cola Zero 330ml';
  const record = (id: string, barcode: string | null, name = COLA): FoldProduct => ({ id, name, barcode, mergedIntoId: null });
  const on = (chain: string, code: string, productId: string, itemName = COLA): FoldMapping => ({ chain, code, productId, itemName });
  const foldOf = (barcodes: string[], mappings: FoldMapping[], products: FoldProduct[]) => planGtinFolds({
    itemGtins: barcodes.map((barcode) => ({ chain: 'masoutis', code: 'M1', barcode })), mappings, products, differentWith: new Map(),
  });

  it('finds the record that carries the number in the other spelling', () => {
    expect(foldOf([PADDED], [on('masoutis', 'M1', 'own')], [record('own', null), record('gtin', EAN8)]).folds).toEqual([expect.objectContaining({ from: 'own', to: 'gtin' })]);
    expect(foldOf([US12], [on('masoutis', 'M1', 'own')], [record('own', null), record('gtin', US13)]).folds).toEqual([expect.objectContaining({ from: 'own', to: 'gtin' })]);
  });

  it('takes both spellings on one item for one barcode', () => {
    const p = foldOf([US12, US13], [on('masoutis', 'M1', 'own')], [record('own', null), record('gtin', US13)]);
    expect(p.folds).toHaveLength(1);
    expect(p.skipped.severalGtins).toBe(0);
  });

  it('leaves an item on either of two such records: at home, no conflict', () => {
    const twins = [record('a', EAN8), record('b', PADDED)];
    for (const home of ['a', 'b']) {
      const p = foldOf([PADDED], [on('masoutis', 'M1', home)], twins);
      expect(p.folds).toEqual([]);
      expect(p.skipped.conflict).toBe(0);
    }
  });

  it('picks the one with most store items, whatever order the records come in', () => {
    const products = [record('a', EAN8), record('b', PADDED), record('own', null)];
    const mappings = [on('masoutis', 'M1', 'own'), on('ab', '1', 'b'), on('mymarket', '2', 'b'), on('galaxias', '3', 'a')];
    expect(foldOf([PADDED], mappings, products).folds[0].to).toBe('b');
    expect(foldOf([PADDED], mappings, [...products].reverse()).folds[0].to).toBe('b');
  });

  it('never moves an item by a private code, padded or not', () => {
    for (const code of ['21011337', '0000021011337']) {
      expect(foldOf([code], [on('masoutis', 'M1', 'own')], [record('own', null), record('gtin', '0000021011337')]).folds).toEqual([]);
    }
  });
});
