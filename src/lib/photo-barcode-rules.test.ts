import { describe, expect, it } from 'vitest';
import { decidePhotoBarcodes, looksMultipack, makerOf, otherNameAgrees, type PhotoItem } from './photo-barcode-rules';

const NOUNOU = '5206851071410'; // read 12-19 on Σκλαβενίτης' photo of ΝΟΥΝΟΥ Στραγγιστό 1kg
const DROLIO = '5202576872240';
const SOUPLINE = '8718951733787';

// Each read found twice unless said otherwise (a real barcode is found by several overlapping reads).
const item = (code: string, name: string, photos: [string, string[], number?][]) => ({
  code, name, photos: photos.map(([sha1, codes, n = 2]) => ({ sha1, codes, hits: Object.fromEntries(codes.map((c) => [c, n])) })),
});
const MAKERS = [NOUNOU, DROLIO, SOUPLINE].map((b) => makerOf(b)!);
const decide = (items: PhotoItem[], others: Record<string, string[]> = {}, deduced: Record<string, string[]> = {}, makers = MAKERS) =>
  decidePhotoBarcodes({
    items,
    othersOf: new Map(Object.entries(others)),
    deducedOf: new Map(Object.entries(deduced).map(([k, v]) => [k, new Set(v)])),
    knownMakers: new Set(makers),
  });

describe('decidePhotoBarcodes', () => {
  it('accepts one barcode that other stores name the same way', () => {
    const r = decide(
      [item('1506512', 'ΝΟΥΝΟΥ Γιαούρτι Στραγγιστό 1kg', [['a', []], ['b', [NOUNOU]]])],
      { [NOUNOU]: ['NOYNOY Στραγγιστό Γιαούρτι 1kg', 'Γιαούρτι Στραγγιστό ΝΟΥΝΟΥ 1κιλ'] },
      { 1506512: [NOUNOU] },
    );
    expect(r.accepted).toEqual([{ code: '1506512', name: 'ΝΟΥΝΟΥ Γιαούρτι Στραγγιστό 1kg', barcode: NOUNOU }]);
    expect(r.held).toEqual([]);
  });

  it('accepts a barcode no other store sells', () => {
    const r = decide([item('1423252', 'DROLIO Ελαιόλαδο 1lt', [['a', [DROLIO]]])]);
    expect(r.accepted.map((a) => a.barcode)).toEqual([DROLIO]);
  });

  // 12-23, checked on the packs: 5208046040881, 8718951733787 and 5202302010014 were printed.
  it.each([['1452482', 'DROLIO Απορρυπαντικό Υγρό 30 πλύσεις', '4209006040881'], ['1648174', 'Soupline Aroma Μαλακτικό 1,26lt', '0728811733787'], ['5400221', 'Ελιές Θρούμπες LELIA 150g', '1282322010014']])(
    'holds a barcode misread the same way every time (%s %s)', (code, name, misread) => {
      const r = decide([item(code, name, [['a', [misread], 5]])]);
      expect(r.accepted).toEqual([]);
      expect(r.held[0].reason).toBe('no store has a barcode of this maker');
    });

  it('takes an unknown maker when another store or the deduction confirms the code', () => {
    const HERRING = '3038680065955';
    const one = [item('1226092', 'Καπνιστή Ρέγγα YORK φιλέτο 200g', [['a', [HERRING]]])];
    expect(decide(one).accepted).toEqual([]);
    expect(decide(one, { [HERRING]: ['YORK Ρέγγα Φιλέτο Καπνιστή 200γρ'] }).accepted).toHaveLength(1);
    expect(decide(one, {}, { 1226092: [HERRING] }).accepted).toHaveLength(1);
  });

  it('ignores photos with no barcode and codes that are no universal GTIN', () => {
    const r = decide([item('1', 'Φέτα 400g', [['a', []], ['b', ['2000000123455', '1234']]])]);
    expect(r).toEqual({ accepted: [], held: [] });
  });

  it('holds two different barcodes on one item', () => {
    const r = decide([item('1', 'DROLIO Ελαιόλαδο 1lt', [['a', [DROLIO]], ['b', [SOUPLINE]]])]);
    expect(r.accepted).toEqual([]);
    expect(r.held[0].reason).toBe('several barcodes in its photos');
  });

  it('takes the one of two reads that another store confirms (the other is a misread of the same bars)', () => {
    const r = decide(
      [item('1078418', 'LURPAK Soft Μείγμα με Ελαιόλαδο 225g', [['a', ['5740900401655', '9740968401655']]])],
      { 5740900401655: ['Lurpak Soft Ελαιόλαδο 225gr'] },
    );
    expect(r.accepted.map((x) => x.barcode)).toEqual(['5740900401655']);
  });

  it('holds two reads when neither or both are confirmed', () => {
    const two = item('1', 'ΤΟΠ Ξίδι Βαλσάμικο 250ml', [['a', ['1281126210002', '5201106210002']]]);
    expect(decide([two]).held[0].reason).toBe('several barcodes in its photos');
    expect(decide([two], { 1281126210002: ['ΤΟΠ Ξίδι Βαλσάμικο 250ml'], 5201106210002: ['ΤΟΠ Ξύδι Βαλσάμικο 250ml'] }).held).toHaveLength(1);
  });

  it('holds a photo the store shows on another item too', () => {
    const r = decide([
      item('1', 'Soupline Μαλακτικό 1,3lt', [['same', [SOUPLINE]]]),
      item('2', 'Soupline Μαλακτικό Λεβάντα 1,3lt', [['same', [SOUPLINE]]]),
    ]);
    expect(r.accepted).toEqual([]);
    expect(r.held.map((h) => h.reason)).toEqual(['same photo as item 2', 'same photo as item 1']);
  });

  it('holds one barcode read for two items (different photos)', () => {
    const r = decide([
      item('1', 'Soupline Μαλακτικό 1,3lt', [['x', [SOUPLINE]]]),
      item('2', 'Soupline Μαλακτικό 1,3lt Δώρο', [['y', [SOUPLINE]]]),
    ]);
    expect(r.accepted).toEqual([]);
    expect(r.held.map((h) => h.reason)).toEqual(['same barcode read for item 2', 'same barcode read for item 1']);
  });

  it('a deduced barcode with zeros before it confirms the read (2026-12-25)', () => {
    const r = decide([item('1', 'Coca-Cola Zero 330ml', [['a', ['54492387']]])], {}, { 1: ['0000054492387'] });
    expect(r.held).toEqual([]);
    expect(r.accepted).toEqual([{ code: '1', name: 'Coca-Cola Zero 330ml', barcode: '54492387' }]);
  });

  it('holds a read that contradicts the barcode deduced earlier', () => {
    const r = decide([item('1', 'DROLIO Ελαιόλαδο 1lt', [['a', [DROLIO]]])], {}, { 1: [NOUNOU] });
    expect(r.held[0].reason).toBe(`deduced ${NOUNOU} earlier`);
  });

  it('holds a read when another store names another size', () => {
    const r = decide(
      [item('1', 'ΝΟΥΝΟΥ Γιαούρτι Στραγγιστό 1kg', [['a', [NOUNOU]]])],
      { [NOUNOU]: ['ΝΟΥΝΟΥ Γιαούρτι Στραγγιστό 1kg', 'ΝΟΥΝΟΥ Γιαούρτι Στραγγιστό 3x200g'] },
    );
    expect(r.held[0].reason).toMatch(/^other store names another size/);
  });

  it('holds a read when no other store names the brand or the flavour', () => {
    const r = decide(
      [item('1', 'ΝΟΥΝΟΥ Γιαούρτι Στραγγιστό 1kg', [['a', [NOUNOU]]])],
      { [NOUNOU]: ['ΦΑΓΕ Total Γιαούρτι 1kg'] },
    );
    expect(r.held[0].reason).toMatch(/^no other store's name agrees/);
  });

  it('holds a barcode read once that nothing confirms (a misread can pass the check digit)', () => {
    const r = decide([item('1', 'DROLIO Ελαιόλαδο 1lt', [['a', [DROLIO], 1]])]);
    expect(r.held[0].reason).toBe('read only once, nothing to confirm it');
  });

  it('accepts a barcode read once when another store or the deduction confirms it', () => {
    const one = item('1506512', 'ΝΟΥΝΟΥ Γιαούρτι Στραγγιστό 1kg', [['a', [NOUNOU], 1]]);
    expect(decide([one], { [NOUNOU]: ['ΝΟΥΝΟΥ Στραγγιστό 1kg'] }).accepted).toHaveLength(1);
    expect(decide([one], {}, { 1506512: [NOUNOU] }).accepted).toHaveLength(1);
  });

  it('counts reads across photos, and a photo with no hit count as one read', () => {
    const r = decide([{ code: '1', name: 'DROLIO Ελαιόλαδο 1lt', photos: [{ sha1: 'a', codes: [DROLIO] }, { sha1: 'b', codes: [DROLIO] }] }]);
    expect(r.accepted).toHaveLength(1);
  });

  it('holds a multipack that no other store sells', () => {
    const r = decide([item('1', 'ΝΟΥΝΟΥ Γάλα Εβαπορέ 6x400g', [['a', [NOUNOU]]])]);
    expect(r.held[0].reason).toBe('multipack, no other store to compare');
  });
});

describe('looksMultipack', () => {
  it.each([
    ['ΝΟΥΝΟΥ Γάλα 6x400g', true],
    ['Coca-Cola 6Χ330ml', true],
    ['Μπύρα 4 x 500ml', true],
    ['Σαπούνι 2+1 Δώρο', true],
    ['Χαρτί Κουζίνας 3 τεμ.', true],
    ['Ελαιόλαδο 1lt', false],
    ['Γιαούρτι 2% 1kg', false],
    ['Ρύζι 1x500g', false],
  ])('%s → %s', (name, want) => {
    expect(looksMultipack(name)).toBe(want);
  });
});

describe('otherNameAgrees', () => {
  it('needs the same size and the brand', () => {
    expect(otherNameAgrees('ΝΟΥΝΟΥ Γιαούρτι Στραγγιστό 1kg', 'NOYNOY Στραγγιστό 1κιλ')).toBe(true);
    expect(otherNameAgrees('ΝΟΥΝΟΥ Γιαούρτι Στραγγιστό 1kg', 'ΝΟΥΝΟΥ Στραγγιστό 500g')).toBe(false);
  });
  it('reads a brand typed with a Greek capital inside a Latin word (12-19, Σκλαβενίτης)', () => {
    expect(otherNameAgrees('ΒLUE DRAGON Easy Sushi Ξίδι Ρυζιού 150ml', 'Blue Dragon Ξύδι Ρυζιού Ιαπωνικό 150ml.')).toBe(true);
    expect(otherNameAgrees('ΒLUE DRAGON Ξίδι Ρυζιού 150ml', 'Kikkoman Ξύδι Ρυζιού 150ml')).toBe(false);
  });
});
