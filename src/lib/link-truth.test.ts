import { describe, expect, it } from 'vitest'
import { beforeCut, contradictedLinks, CUT_MODEL, cutReason, identicalNames, MAX_BARCODES_PER_ITEM, printedBarcode, usableBarcodes, WALL_MODELS, type TruthLink } from './link-truth'

// Real EAN-13 codes (valid check digits).
const X = '5201193216390', Y = '8076800195057';

// items: chain#code → [name, ...barcodes]; links: [a, b, model?]
function run(items: Record<string, string[]>, links: [string, string, string?][], apart: [string, string][] = []) {
  const barcodesOf = new Map(Object.entries(items).filter(([, v]) => v.length > 1).map(([k, v]) => [k, new Set(v.slice(1))]));
  const rows: TruthLink[] = links.map(([a, b, model = 'openai/gpt-oss-120b low']) => ({ pairKey: `${a}=${b}`, a, b, model }));
  const cuts = contradictedLinks({ links: rows, apart, barcodesOf, nameOf: (k) => items[k]?.[0] });
  return Object.fromEntries(cuts.map((c) => [c.pairKey, c.why]));
}

describe('links the barcodes contradict', () => {
  // The case that started it: ΑΒ wrote no brand, one name link joined two makers.
  it('cuts the one name link that joins two makers, and keeps both groups', () => {
    const cuts = run({
      'ab#1': ['BARILLA Μακαρόνι Κοφτό 500g', X], 'bazaar#1': ['Barilla Κοφτό Μακαρονάκι 500gr', X],
      'galaxias#2': ['MISKO ΜΑΚΑΡΟΝΙ ΚΟΦΤΟ 500GR', Y], 'masoutis#2': ['Misko Μακαρόνι Κοφτό 500γρ.', Y],
    }, [['ab#1', 'bazaar#1', 'barcode'], ['galaxias#2', 'masoutis#2', 'barcode'], ['ab#1', 'galaxias#2']]);
    expect(cuts).toEqual({ 'ab#1=galaxias#2': 'barcodes differ' });
  });

  it('keeps an old and a new barcode of one product together when the names are identical', () => {
    const items = { 'ab#1': ['ΙΟΝ Σοκολάτα Γάλακτος 100g', X], 'bazaar#1': ['Ίον σοκολάτα γάλακτος 100gr', Y], 'lidl#1': ['Σοκολάτα Γάλακτος ΙΟΝ 100g'] };
    expect(run(items, [['ab#1', 'bazaar#1']])).toEqual({});
    // … also when only an item without a barcode stands between them.
    expect(run(items, [['ab#1', 'lidl#1'], ['bazaar#1', 'lidl#1']])).toEqual({});
  });

  it('one store that sells both under different names proves two products', () => {
    const cuts = run({
      'ab#1': ['ΙΟΝ Σοκολάτα Γάλακτος 100g', X], 'masoutis#1': ['Ίον Γάλακτος Κλασική 100γρ.', X],
      'bazaar#2': ['Ίον σοκολάτα γάλακτος 100gr', Y], 'masoutis#2': ['Ίον Γάλακτος Αμύγδαλα Ολόκληρα 100γρ.', Y],
    }, [['ab#1', 'masoutis#1', 'barcode'], ['bazaar#2', 'masoutis#2', 'barcode'], ['ab#1', 'bazaar#2', 'name-exact']]);
    expect(cuts).toEqual({ 'ab#1=bazaar#2': 'barcodes differ' });
  });

  it('an item without a barcode goes to the closest name', () => {
    const cuts = run({
      'sklavenitis#9': ['MISKO Μακαρόνι Κοφτό 500g'],
      'ab#1': ['BARILLA Μακαρόνι Κοφτό 500g', X], 'galaxias#2': ['MISKO ΜΑΚΑΡΟΝΙ ΚΟΦΤΟ 500GR', Y],
    }, [['ab#1', 'sklavenitis#9'], ['galaxias#2', 'sklavenitis#9']]);
    expect(cuts).toEqual({ 'ab#1=sklavenitis#9': 'closer to another' });
  });

  it('equally close to two barcodes: to neither', () => {
    const cuts = run({
      'sklavenitis#9': ['Dettol Κρεμοσάπουνο 750ml'],
      'ab#1': ['Dettol Κρεμοσάπουνο Χαμομήλι 750ml', X], 'galaxias#2': ['Dettol Κρεμοσάπουνο Τριαντάφυλλο 750ml', Y],
    }, [['ab#1', 'sklavenitis#9'], ['galaxias#2', 'sklavenitis#9']]);
    expect(Object.values(cuts)).toEqual(['between two barcodes', 'between two barcodes']);
  });

  it('leaves alone what no barcode can judge, and what a person decided', () => {
    expect(run({ 'ab#1': ['Α'], 'lidl#1': ['Β'] }, [['ab#1', 'lidl#1']])).toEqual({});
    expect(run({ 'ab#1': ['Misko Κοφτό 500g', X], 'lidl#1': ['Barilla Πέννες 500g', Y] }, [['ab#1', 'lidl#1', 'owner']])).toEqual({});
  });
});

describe('two items read as different never meet', () => {
  it('through a third item: its weaker link goes', () => {
    const items = { 'ab#1': ['Nivea Κρέμα Ημέρας SPF15 50ml'], 'bazaar#2': ['Nivea Κρέμα Ημέρας SPF30 50ml'], 'lidl#3': ['Nivea Κρέμα Ημέρας SPF30 50ml'] };
    const cuts = run(items, [['ab#1', 'lidl#3'], ['bazaar#2', 'lidl#3']], [['ab#1', 'bazaar#2']]);
    expect(cuts).toEqual({ 'ab#1=lidl#3': 'read as different' });
  });

  // ΑΒ's Peppa Pig cereal carries the barcodes of two cereals.
  it('even when one item carries the barcodes of both: it keeps the closest', () => {
    const cuts = run({
      'ab#1': ['Nutri Valley Peppa Pig Honey Rings 375g', X, Y],
      'bazaar#1': ['Nutri Valley Peppa Pig Honey Rings 375gr', X], 'galaxias#2': ['Nutri Valley PJ Masks Fruity Rings 375g', Y],
    }, [['ab#1', 'galaxias#2', 'barcode'], ['ab#1', 'bazaar#1', 'barcode']], [['bazaar#1', 'galaxias#2']]);
    expect(cuts).toEqual({ 'ab#1=galaxias#2': 'read as different' });
  });

  it('is stable: its own cuts, given back as links, are cut again', () => {
    const items = { 'ab#1': ['BARILLA Κοφτό 500g', X], 'galaxias#2': ['MISKO ΚΟΦΤΟ 500GR', Y], 'lidl#3': ['Misko Κοφτό 500g'] };
    const links: [string, string][] = [['ab#1', 'galaxias#2'], ['ab#1', 'lidl#3'], ['galaxias#2', 'lidl#3']];
    expect(run(items, links)).toEqual(run(items, [...links].reverse()));
  });
});

describe('barcodes that may speak', () => {
  it('drops an item that answers to too many (My Market\'s Arla had 41), and in-store codes', () => {
    const digit = (s: string) => (10 - ([...s].reduce((t, d, i) => t + Number(d) * (i % 2 ? 3 : 1), 0) % 10)) % 10;
    const many = Array.from({ length: MAX_BARCODES_PER_ITEM + 1 }, (_, i) => `52011932${String(i).padStart(4, '0')}`).map((s) => s + digit(s));
    const out = usableBarcodes([...many.map((barcode) => ({ item: 'mymarket#38531', barcode })), { item: 'ab#1', barcode: X }, { item: 'ab#2', barcode: '2101368000000' }]);
    expect([...out]).toEqual([['ab#1', new Set([X])]]);
  });

  it('reads a padded EAN-8 as the code on the pack', () => {
    expect(printedBarcode('0000050173808')).toBe('50173808');
    expect(printedBarcode(X)).toBe(X);
  });

  it('identical names: the wording may differ in case, accents and units, never in variant or size', () => {
    expect(identicalNames('MISKO ΜΑΚΑΡΟΝΙ ΚΟΦΤΟ 500GR', 'Misko Μακαρόνι Κοφτό 500g')).toBe(true);
    expect(identicalNames('Misko Μακαρόνι Κοφτό 500g', 'Misko Μακαρόνι Κοφτό 1kg')).toBe(false);
    expect(identicalNames('Misko', null)).toBe(false);
  });
});

describe('a cut remembers what it was', () => {
  it('and gives it back', () => {
    const was = { model: 'openai/gpt-oss-120b low', reason: 'same product [A: - | B: σακούλα] · was unsure' };
    expect(beforeCut(cutReason('barcodes differ', was))).toEqual(was);
    expect(beforeCut(cutReason('closer to another', { model: 'name-exact', reason: null }))).toEqual({ model: 'name-exact', reason: '' });
    expect(beforeCut('barcode 5201 · was unsure')).toBeNull();
    expect(cutReason('barcodes differ', { model: 'm', reason: 'x'.repeat(900) })).toHaveLength(400);
  });

  it('its own mark is no wall', () => expect(WALL_MODELS.has(CUT_MODEL)).toBe(false));
});
