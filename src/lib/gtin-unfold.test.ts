import { describe, expect, it } from 'vitest';
import { joinsToCheck, planUnfolds, type UnfoldInput } from './gtin-unfold.ts';
import { planGtinFolds } from './gtin-fold.ts';
import { linkGraph } from './item-links.ts';

// Real EAN-13 codes (valid check digits).
const WHITE = '5204222575017', RED = '5204222575024', SODA = '5201156031947';

// Σκλαβενίτης' red wine was joined to the white one that ΑΒ and Bazaar sell.
const base: UnfoldInput = {
  itemGtins: [
    { chain: 'ab', code: 'W1', barcode: WHITE, source: 'wolt' },
    { chain: 'ab', code: 'R1', barcode: RED, source: 'wolt' },
  ],
  mappings: [
    { chain: 'ab', code: 'W1', productId: 'white', itemName: 'ΚΤΗΜΑ ΓΕΡΟΒΑΣΙΛΕΙΟΥ Οίνος Λευκός 750ml', via: 'barcode' },
    { chain: 'ab', code: 'R1', productId: 'red', itemName: 'ΚΤΗΜΑ ΓΕΡΟΒΑΣΙΛΕΙΟΥ Οίνος Ερυθρός 750ml', via: 'barcode' },
    { chain: 'sklavenitis', code: 'S1', productId: 'white', itemName: 'ΚΤΗΜΑ ΓΕΡΟΒΑΣΙΛΕΙΟΥ Ερυθρός Οίνος ΠΓΕ 750ml', via: 'inferred' },
  ],
  products: [
    { id: 'white', name: 'ΚΤΗΜΑ ΓΕΡΟΒΑΣΙΛΕΙΟΥ Οίνος Λευκός 750ml', barcode: WHITE, mergedIntoId: null, home: 'ab' },
    { id: 'red', name: 'ΚΤΗΜΑ ΓΕΡΟΒΑΣΙΛΕΙΟΥ Οίνος Ερυθρός 750ml', barcode: RED, mergedIntoId: null, home: 'ab' },
    { id: 'old', name: 'ΚΤΗΜΑ ΓΕΡΟΒΑΣΙΛΕΙΟΥ Ερυθρός Οίνος ΠΓΕ 750ml', barcode: null, mergedIntoId: 'white', home: 'sklavenitis' },
  ],
};
type Link = [string, string];
const plan = (over: Partial<UnfoldInput> = {}, links: Link[] = []) => {
  const input = { ...base, ...over };
  const at = (k: string) => ({ chain: k.split('#')[0], code: k.split('#')[1] });
  const graph = linkGraph(links.map(([a, b]) => ({ chainA: at(a).chain, codeA: at(a).code, chainB: at(b).chain, codeB: at(b).code, verdict: 'same' })));
  return planUnfolds(input, joinsToCheck(input), graph).map((u) => [`${u.chain}#${u.code}`, u.to, u.why]);
};

describe('a joined item goes back', () => {
  it('to its own old record when no barcode and no link ties it to the product', () => {
    expect(plan()).toEqual([['sklavenitis#S1', 'old', 'no barcode']]);
    // Linked to the red one only: that says nothing for the white one.
    expect(plan({}, [['sklavenitis#S1', 'ab#R1']])).toEqual([['sklavenitis#S1', 'old', 'no barcode']]);
  });

  it('not while its deduced barcode, or one of its own, names the product', () => {
    const own = (source: string, barcode = WHITE) => ({ itemGtins: [...base.itemGtins, { chain: 'sklavenitis', code: 'S1', barcode, source }] });
    expect(plan(own('inferred'))).toEqual([]);
    expect(plan(own('wolt'))).toEqual([]);
    expect(plan({ ...own('inferred', RED), aliases: [{ barcode: RED, productId: 'white' }] })).toEqual([]);
    expect(plan(own('inferred', RED))).toHaveLength(1);
  });

  // Μασούτης and Wolt pad an EAN-8 with zeros: one barcode, two spellings.
  it('reads a padded barcode as the one on the pack', () => {
    const cola = { ...base.products[0], id: 'light', name: 'COCA COLA LIGHT 500ml', barcode: '54492387' };
    const input = {
      products: [cola], mappings: [{ chain: 'sklavenitis', code: 'C1', productId: 'light', itemName: 'COCA-COLA Light 500ml', via: 'inferred' }],
      itemGtins: [{ chain: 'sklavenitis', code: 'C1', barcode: '0000054492387', source: 'inferred' }],
    };
    expect(plan(input)).toEqual([]);
  });

  it('not while its links still reach an item that carries the barcode, also through another item', () => {
    expect(plan({}, [['sklavenitis#S1', 'ab#W1']])).toEqual([]);
    expect(plan({}, [['sklavenitis#S1', 'lidl#L1'], ['lidl#L1', 'ab#W1']])).toEqual([]);
  });

  it('when its name states another size, whatever else holds it', () => {
    const six = plan({
      products: [
        { id: 'can', name: 'Ήβη Σόδα 330ml', barcode: SODA, mergedIntoId: null, home: 'galaxias' },
        { id: 'six', name: 'ΗΒΗ σόδα 330ml 6τεμ', barcode: null, mergedIntoId: 'can', home: 'discountmarkt' },
      ],
      mappings: [
        { chain: 'galaxias', code: SODA, productId: 'can', itemName: 'ΗΒΗ ΣΟΔΑ SLEEK ΚΟΥΤΙ 330ML', via: 'barcode' },
        { chain: 'discountmarkt', code: 'D1', productId: 'can', itemName: 'ΗΒΗ σόδα 6x330ml', via: 'inferred' },
      ],
      itemGtins: [{ chain: 'galaxias', code: SODA, barcode: SODA, source: 'feed' }, { chain: 'discountmarkt', code: 'D1', barcode: SODA, source: 'inferred' }],
    }, [['discountmarkt#D1', `galaxias#${SODA}`]]);
    expect(six).toEqual([['discountmarkt#D1', 'six', 'size']]);
  });

  it('not when the names word one weight in two ways', () => {
    const yeast = plan({
      products: [
        { id: 'one', name: 'Mac Magic Ξηρή Μαγιά 27gr', barcode: SODA, mergedIntoId: null, home: 'galaxias' },
        { id: 'own', name: 'MAC MAGIC Ξηρή Μαγιά Στιγμής 3x9γρ', barcode: null, mergedIntoId: 'one', home: 'marketin' },
      ],
      mappings: [
        { chain: 'galaxias', code: SODA, productId: 'one', itemName: 'MAC MAGIC ΜΑΓΙΑ 27ΓΡ', via: 'barcode' },
        { chain: 'marketin', code: 'M1', productId: 'one', itemName: 'MAC MAGIC Ξηρή Μαγιά Στιγμής 3x9γρ', via: 'inferred' },
      ],
      itemGtins: [{ chain: 'galaxias', code: SODA, barcode: SODA, source: 'feed' }, { chain: 'marketin', code: 'M1', barcode: SODA, source: 'inferred' }],
    }, [['marketin#M1', `galaxias#${SODA}`]]);
    expect(yeast).toEqual([]);
  });

  it('gives each item its own record, and none that belongs to another item or store', () => {
    const fage = (n: string) => `ΦΑΓΕ Total Στραγγιστό Γιαούρτι ${n} 1kg`;
    const input = {
      products: [
        { id: 'p5', name: 'Φάγε Total Γιαούρτι 5% 1kg', barcode: '5201054002087', mergedIntoId: null, home: 'ab' },
        { id: 'o2', name: fage('2%'), barcode: null, mergedIntoId: 'p5', home: 'marketin' },
        { id: 'o0', name: fage('0%'), barcode: null, mergedIntoId: 'p5', home: 'marketin' },
        { id: 'ox', name: fage('0%'), barcode: null, mergedIntoId: 'p5', home: 'lidl' },
      ],
      mappings: ['0%', '2%', '10%'].map((n) => ({ chain: 'marketin', code: n, productId: 'p5', itemName: fage(n), via: 'inferred' })),
      itemGtins: [],
    };
    expect(plan(input)).toEqual([['marketin#0%', 'o0', 'no barcode'], ['marketin#2%', 'o2', 'no barcode'], ['marketin#10%', null, 'no barcode']]);
  });

  it('leaves every other kind of join alone', () => {
    for (const via of ['barcode', 'catalog', 'cache', null]) {
      expect(plan({ mappings: base.mappings.map((m) => (m.via === 'inferred' ? { ...m, via } : m)) })).toEqual([]);
    }
  });
});

describe('an untied item without a record of its own', () => {
  const mappings = base.mappings.map((m) => ({ ...m }));
  const itemGtins = [{ chain: 'sklavenitis', code: 'S1', barcode: RED }];
  const fold = (over: object) => planGtinFolds({ itemGtins, mappings, products: base.products, differentWith: new Map(), ...over });

  it('moves straight to the product its own barcode names', () => {
    const p = fold({ provenItems: new Set(['sklavenitis#S1']), untied: new Set(['sklavenitis#S1']) });
    expect(p.folds).toEqual([expect.objectContaining({ from: 'white', to: 'red', corrected: true })]);
    expect(p.shells).toEqual([]);
  });

  it('stays for a person when that barcode is only deduced, or it was never untied', () => {
    expect(fold({ provenItems: new Set(), untied: new Set(['sklavenitis#S1']) }).skipped.conflict).toBe(1);
    expect(fold({ provenItems: new Set(['sklavenitis#S1']) }).skipped.conflict).toBe(1);
  });
});
