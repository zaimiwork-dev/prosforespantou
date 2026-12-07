import { describe, expect, it } from 'vitest';
import { aliasConflict, planBarcodeAliases, wordsApart, type AliasProduct } from './barcode-aliases';

const [G1, G2, G3, G4, G5, G6, G7, G8] = [
  '5201111000018', '5201111000025', '5201111000032', '5201111000049',
  '5201111000056', '5201111000063', '5201111000070', '5201111000087',
];
const p = (id: string, name: string, barcode: string | null, mergedIntoId: string | null = null): AliasProduct =>
  ({ id, name, barcode, mergedIntoId, brand: null });

describe('aliasConflict', () => {
  it('accepts the same product written two ways', () => {
    expect(aliasConflict(p('a', 'Axe Africa Ανδρικό Αποσμητικό Roll On 50ml', G1), p('b', 'Axe Αποσμητικό Rollon Africa 50ml', G2))).toBeNull();
  });
  it('refuses another size, another flavour, another brand', () => {
    expect(aliasConflict(p('a', 'Jacobs Καφές Φίλτρου Εκλεκτός 250g', G1), p('b', 'Jacobs Καφές Φίλτρου Εκλεκτός 500g', G2))).toBe('size');
    expect(aliasConflict(p('a', 'Fairy Υγρό Πιάτων Λεμόνι 900ml', G1), p('b', 'Fairy Υγρό Πιάτων Μήλο 900ml', G2))).not.toBeNull();
    expect(aliasConflict(p('a', 'BONOMI Σαβαγιάρ 200g', G1), p('b', 'Dolci Σαβουαγιάρ 200γρ.', G2))).not.toBeNull();
  });
  it('refuses names that each hold a word the other lacks', () => {
    expect(wordsApart('Elvive Extraordinary Oil Λάδι Μαλλιών 100ml', 'ELVIVE Μάσκα Μαλλιών Extraordinary Oil 100ml')).toBe(true);
    expect(wordsApart('Fix Μπύρα Φιάλη 500ml', 'FIX Μπύρα Lager Φιάλη 500ml')).toBe(false);
  });
  it('reads one word written two ways as the same word', () => {
    expect(wordsApart('Trident Senses Τσίχλες Δυόσμος 27γρ', 'TRIDENT Τσίκλα Senses Δυόσμος 27gr')).toBe(false);
    expect(wordsApart('Merito Σπρέι Σιδερώματος 500ml.', 'Merito Spray Σιδερώματος 500ml')).toBe(false);
    expect(wordsApart('Tessera Πιρούνι Ξύλινο 16cm 8τμχ', 'TESSERA Πιρούνια Ξύλινα 16cm 8τεμ')).toBe(false);
    // Still apart: another scent, another size word.
    expect(wordsApart('BREF Μπλοκ Τουαλέτας WC Blue Activ Floral 2x50g', 'Bref Wc Self Active Μπλοκ Τουαλέτας Flower 2x50γρ')).toBe(true);
    expect(wordsApart('Diana Καλσόν Starlyn 20Den Large Caramel', 'Diana Καλσόν Starlyn 20Den XLarge Caramel')).toBe(true);
    expect(wordsApart('Alfa Παραδοσιακή Μετσόβου Σπανάκι 850gr', 'Alfa Σπανακοτυρόπιτα Παραδοσιακή Μετσόβου 850γρ')).toBe(true);
  });
});

describe('planBarcodeAliases', () => {
  const products = [
    p('p1', 'Axe Africa Ανδρικό Αποσμητικό Roll On 50ml', G1),
    p('p2', 'Axe Αποσμητικό Rollon Africa 50ml', G2),
    p('p3', 'Diana Καλσόν Starlyn 20Den Large Caramel', G3),
    p('p4', 'Diana Καλσόν Starlyn 20Den XLarge Caramel', G4),
  ];
  const mappings = [
    { chain: 'ab', code: '1', productId: 'p1' },
    { chain: 'masoutis', code: '9', productId: 'p1' },
    { chain: 'mymarket', code: '5', productId: 'p2' },
    { chain: 'mymarket', code: '7', productId: 'p3' },
  ];

  it('folds the record fewer stores use into the other and keeps its GTIN as an alias', () => {
    const plan = planBarcodeAliases({
      itemGtins: [{ chain: 'ab', code: '1', barcode: G1 }, { chain: 'ab', code: '1', barcode: G2 }],
      mappings, products,
    });
    expect(plan.merges).toEqual([expect.objectContaining({ from: 'p2', into: 'p1', barcode: G2 })]);
    expect(plan.aliases).toEqual([{ barcode: G2, productId: 'p1' }]);
  });

  it('never ties sizes of one range under a shelf code', () => {
    const plan = planBarcodeAliases({
      itemGtins: [{ chain: 'mymarket', code: '7', barcode: G3 }, { chain: 'mymarket', code: '7', barcode: G4 }],
      mappings, products,
    });
    expect(plan.merges).toHaveLength(0);
  });

  it('needs a Product for every GTIN, and at most three GTINs', () => {
    const unknown = planBarcodeAliases({
      itemGtins: [{ chain: 'ab', code: '1', barcode: G1 }, { chain: 'ab', code: '1', barcode: G5 }], mappings, products,
    });
    expect(unknown.skipped.unknown).toBe(1);
    const many = planBarcodeAliases({
      itemGtins: [G1, G2, G5, G6].map((barcode) => ({ chain: 'ab', code: '1', barcode })), mappings, products,
    });
    expect(many.skipped.tooMany).toBe(1);
  });

  it('respects a «different» verdict between items on the two records', () => {
    const plan = planBarcodeAliases({
      itemGtins: [{ chain: 'ab', code: '1', barcode: G1 }, { chain: 'ab', code: '1', barcode: G2 }],
      mappings, products,
      differentWith: new Map([['masoutis#9', new Set(['mymarket#5'])]]),
    });
    expect(plan.merges).toHaveLength(0);
    expect(plan.skipped.verdict).toBe(1);
  });

  it('reads a GTIN on an already merged record, or a recorded alias, as its live Product', () => {
    const plan = planBarcodeAliases({
      itemGtins: [{ chain: 'ab', code: '1', barcode: G7 }, { chain: 'ab', code: '1', barcode: G8 }, { chain: 'ab', code: '1', barcode: G1 }],
      mappings,
      products: [...products, p('old', 'Axe Africa Roll On 50ml', G7, 'p1')],
      aliases: [{ barcode: G8, productId: 'p1' }],
    });
    expect(plan.already).toBe(1);
    expect(plan.merges).toHaveLength(0);
  });
});
