import { describe, expect, it } from 'vitest';
import { brandsClash, couldBeTwins, twinCandidates, type TwinItem } from './twin-candidates.ts';

const item = (chain: string, code: string, name: string, more: Partial<TwinItem> = {}): TwinItem => ({ chain, code, name, ...more });

// Real names, 2026-12-31.
const FILLET = item('mymarket', '12066', 'Νιτσιάκος Φιλέτο Στήθος Κοτόπουλου Νωπό 700gr');
const FILLET_SKL = item('sklavenitis', '5850029', 'Κοτόπουλο Φιλέτο Στήθος ΝΙΤΣΙΑΚΟΣ Νωπό 700g');

describe('twinCandidates', () => {
  it('finds the same thing at another store, wherever the name puts the brand', () => {
    const r = twinCandidates({ wanted: [FILLET], others: [FILLET, FILLET_SKL, item('ab', '1', 'Νιτσιάκος Μπούτι Κοτόπουλου Νωπό 700g')] });
    expect(r.map((p) => `${p.b.chain}#${p.b.code}`)).toEqual(['sklavenitis#5850029']);
  });

  it('gives one look-alike per store, the closest, and leaves out what was judged', () => {
    const near = item('ab', 'A1', 'ΜΕΛΙΣΣΑ Πέννες Ριγέ Βιολογικές 500g');
    const nearer = item('ab', 'A2', 'Melissa Πέννες Ριγέ Βιολογικές 500gr');
    const wanted = [item('mymarket', 'M1', 'Melissa Πέννες Ριγέ Βιολογικές 500gr')];
    expect(twinCandidates({ wanted, others: [near, nearer] })).toHaveLength(1);
    expect(twinCandidates({ wanted, others: [near, nearer], skip: (_, b) => b.code === 'A2' }).map((p) => p.b.code)).toEqual(['A1']);
    expect(twinCandidates({ wanted, others: [near, nearer], skip: () => true })).toEqual([]);
  });

  it('asks at most perItem stores', () => {
    const others = ['ab', 'bazaar', 'masoutis', 'galaxias'].map((c) => item(c, '1', 'ALFA Cinnamon Rolls Κανέλα 570g'));
    expect(twinCandidates({ wanted: [item('marketin', '1', 'ALFA Cinnamon Rolls Κανέλα 570γρ')], others })).toHaveLength(3);
  });
});

describe('couldBeTwins', () => {
  const roll = item('skl', '1', 'NOXZEMA Αποσμητικό Roll On Invisible 50ml');
  it('refuses the same store, the same record, another size and two proven barcodes', () => {
    expect(couldBeTwins(roll, { ...roll, chain: 'ab' })).toBe(true);
    expect(couldBeTwins(roll, { ...roll, code: '2' })).toBe(false);
    expect(couldBeTwins({ ...roll, productId: 'p' }, { ...roll, chain: 'ab', productId: 'p' })).toBe(false);
    expect(couldBeTwins(roll, item('ab', '1', 'NOXZEMA Αποσμητικό Roll On Invisible 75ml'))).toBe(false);
    expect(couldBeTwins({ ...roll, barcode: '5201005001466' }, { ...roll, chain: 'ab', barcode: '5201010110016' })).toBe(false);
    // One barcode in two spellings is one barcode; a store's private code says nothing.
    expect(couldBeTwins({ ...roll, barcode: '5201005001466' }, { ...roll, chain: 'ab', barcode: '05201005001466' })).toBe(true);
    expect(couldBeTwins({ ...roll, barcode: '5201005001466' }, { ...roll, chain: 'ab', barcode: '2101368000003' })).toBe(true);
  });

  it('refuses names that say the opposite', () => {
    expect(couldBeTwins(item('ab', '1', 'ΖΑΓΟΡΙ Νερό Ανθρακούχο 1lt'), item('skl', '1', 'ΖΑΓΟΡΙ Νερό Χωρίς Ανθρακικό 1lt'))).toBe(false);
  });
});

describe('brandsClash', () => {
  it('two known brands neither name of which mentions the other', () => {
    const water = (brand: string | null, name: string) => item('ab', '1', name, { brand });
    expect(brandsClash(water('ΙΟΛΗ', 'ΙΟΛΗ Νερό 12x500ml'), water('Κορπή', 'Κορπή Νερό 12x500ml'))).toBe(true);
    expect(brandsClash(water('MELISSA', 'Melissa Πέννες 500g'), water('ΜΕΛΙΣΣΑ', 'ΜΕΛΙΣΣΑ Πέννες 500g'))).toBe(false);
    expect(brandsClash(water('RIO MARE', 'Insalatissime Μεξικάνα'), water('Insalatissime', 'RIO MARE Insalatissime Μεξικάνα'))).toBe(false);
  });
  it('an unknown brand is no clash', () => {
    const a = item('ab', '1', 'Νερό', { brand: 'ΙΟΛΗ' });
    expect(brandsClash(a, item('masoutis', '1', 'Νερό', { brand: null }))).toBe(false);
    expect(brandsClash(a, item('masoutis', '1', 'Νερό', { brand: 'NO BRAND' }))).toBe(false);
    expect(brandsClash(a, item('masoutis', '1', 'Νερό', { brand: 'ΙΔΙΩΤΙΚΗ ΕΤΙΚΕΤΑ' }))).toBe(false);
  });
});
