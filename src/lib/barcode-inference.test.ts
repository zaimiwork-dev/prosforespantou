import { describe, expect, it } from 'vitest';
import { inferBarcodes, partnerCandidates, sizeAgrees, type SameVerdict } from './barcode-inference.ts';

const SANOLA = '5201005001466';
const ALLATINI = '5201010110016';
const v = (over: Partial<SameVerdict>): SameVerdict => ({
  chainA: 'sklavenitis', codeA: 'S1', nameA: 'SANΟΛΑ Ηλιέλαιο 2lt',
  chainB: 'ab', codeB: 'A1', nameB: 'SANOLA Ηλιέλαιο 2lt',
  model: 'claude-sonnet', ...over,
});
const gtins = (entries: [string, string[]][]) => new Map(entries.map(([k, list]) => [k, new Set(list)]));

describe('inferBarcodes', () => {
  it('gives a store with no barcodes the GTIN of an item confirmed the same', () => {
    const r = inferBarcodes({ verdicts: [v({})], gtinsOf: gtins([['ab#A1', [SANOLA]]]) });
    expect(r.inferred).toEqual([{ chain: 'sklavenitis', code: 'S1', name: 'SANΟΛΑ Ηλιέλαιο 2lt', gtin: SANOLA, via: 'claude-sonnet' }]);
  });

  it('works whichever side of the verdict the item is on', () => {
    const r = inferBarcodes({
      verdicts: [v({ chainA: 'ab', codeA: 'A1', nameA: 'SANOLA Ηλιέλαιο 2lt', chainB: 'marketin', codeB: 'M1', nameB: 'SANOLA Ηλιέλαιο 2lt.' })],
      gtinsOf: gtins([['ab#A1', [SANOLA]]]),
    });
    expect(r.inferred.map((x) => `${x.chain}#${x.code}`)).toEqual(['marketin#M1']);
  });

  it('leaves the stores that are asked through their own search, and items with their own barcode', () => {
    expect(inferBarcodes({ verdicts: [v({ chainA: 'masoutis' })], gtinsOf: gtins([['ab#A1', [SANOLA]]]) }).inferred).toEqual([]);
    expect(inferBarcodes({ verdicts: [v({})], gtinsOf: gtins([['ab#A1', [SANOLA]], ['sklavenitis#S1', [ALLATINI]]]) }).inferred).toEqual([]);
  });

  it('skips partners that disagree, other sizes, and a missing brand', () => {
    const disagree = inferBarcodes({
      verdicts: [v({}), v({ chainB: 'mymarket', codeB: 'Y1', nameB: 'Sanola Ηλιέλαιο 2lt' })],
      gtinsOf: gtins([['ab#A1', [SANOLA]], ['mymarket#Y1', [ALLATINI]]]),
    });
    expect(disagree.inferred).toEqual([]);
    expect(disagree.skipped.conflicting).toBe(1);
    const size = inferBarcodes({ verdicts: [v({ nameA: 'SANOLA Ηλιέλαιο 4lt' })], gtinsOf: gtins([['ab#A1', [SANOLA]]]) });
    expect(size.skipped.size).toBe(1);
    const brand = inferBarcodes({
      verdicts: [v({ chainA: 'discountmarkt', codeA: 'D1', nameA: 'Αλεύρι για όλες τις χρήσεις 1κιλ', nameB: 'Αλλατίνη Αλεύρι Για Όλες Τις Χρήσεις 1kg' })],
      gtinsOf: gtins([['ab#A1', [ALLATINI]]]),
    });
    expect(brand.inferred).toEqual([]);
    expect(brand.skipped.brand).toBe(1);
  });

  it('ignores in-store codes on the partner', () => {
    expect(inferBarcodes({ verdicts: [v({})], gtinsOf: gtins([['ab#A1', ['2101368000003']]]) }).inferred).toEqual([]);
  });
});

describe('partnerCandidates', () => {
  const DOVE = '8720181291715';
  const DOVE_200 = '8720181291722';
  const anchor = (over: Partial<import('./barcode-inference.ts').PartnerAnchor>) => ({
    chain: 'ab', code: 'A1', name: 'DOVE Αποσμητικό Spray Invisible Fresh 150ml', gtin: DOVE, ...over,
  });
  const item = { chain: 'sklavenitis', code: 'S1', name: 'DOVE Αποσμητικό Σπρέι Invisible Fresh 150ml' };

  it('proposes a proven look-alike of another store', () => {
    const r = partnerCandidates({ items: [item], anchors: [anchor({})] });
    expect(r.map((c) => c.anchor.gtin)).toEqual([DOVE]);
  });

  it('never proposes another size, the same store, or an in-store code', () => {
    expect(partnerCandidates({ items: [item], anchors: [anchor({ name: 'DOVE Αποσμητικό Spray Invisible Fresh 250ml', gtin: DOVE_200 })] })).toEqual([]);
    expect(partnerCandidates({ items: [item], anchors: [anchor({ chain: 'sklavenitis' })] })).toEqual([]);
    expect(partnerCandidates({ items: [item], anchors: [anchor({ gtin: '2101368000003' })] })).toEqual([]);
  });

  it('keeps one anchor per GTIN, best first, at most perItem', () => {
    const r = partnerCandidates({
      items: [item],
      anchors: [anchor({}), anchor({ chain: 'mymarket', code: 'Y1', name: 'Dove Invisible Fresh Αποσμητικό Spray 150ml' }), anchor({ chain: 'masoutis', code: 'M1', name: 'Dove Αποσμητικό Invisible Fresh Σπρέι 150ml', gtin: '8720181291708' })],
      perItem: 2,
    });
    expect(r).toHaveLength(2);
    expect(new Set(r.map((c) => c.anchor.gtin)).size).toBe(2);
  });
});

describe('sizeAgrees', () => {
  it('treats a size stated on one side only as a mismatch', () => {
    expect(sizeAgrees('ELVIVE Dream Long Σαμπουάν 700ml', 'ELVIVE DREAM LONG ΜΑΣΚΑ ΓΙΑ ΜΑΚΡΙΑ ΜΑΛΛΙΑ')).toBe(false);
    expect(sizeAgrees('PALETTE Βαφή Μαλλιών Νο1 Μαύρο Μπλε', 'PALETTE Intensive Color 1 Μαύρο Μπλε')).toBe(true);
    expect(sizeAgrees('ΦΑΓΕ Total 2% 1kg', 'Φάγε Total 2% 1000gr')).toBe(true);
    expect(sizeAgrees('ΦΑΓΕ Total 2% 1kg', 'Φάγε Total 2% 500gr')).toBe(false);
    expect(sizeAgrees('DIXAN Υγρό Ρούχων Φρεσκάδα Ωκεανού 32μεζ', 'Dixan Υγρό Απορρυπαντικό Φρεσκάδα Ωκεανού 1,44lt 32μεζ')).toBe(true);
    expect(sizeAgrees('DIXAN Υγρό Ρούχων 32μεζ', 'Dixan Υγρό Απορρυπαντικό 1,92lt 42μεζ')).toBe(false);
  });
});

describe('one number in two spellings (2026-12-25)', () => {
  const [US12, US13] = ['070177050610', '0070177050610'];
  const TEA = 'Twinings Earl Grey 50g';
  it('is one answer from two partners, not a conflict', () => {
    const r = inferBarcodes({
      verdicts: [v({ nameA: TEA, nameB: TEA }), v({ nameA: TEA, nameB: TEA, chainB: 'masoutis', codeB: 'M1' })],
      gtinsOf: gtins([['ab#A1', [US12]], ['masoutis#M1', [US13]]]),
    });
    expect(r.skipped.conflicting).toBe(0);
    expect(r.inferred).toMatchObject([{ code: 'S1', gtin: US13 }]);
  });
  it('and one partner that has both still speaks', () => {
    expect(inferBarcodes({ verdicts: [v({ nameA: TEA, nameB: TEA })], gtinsOf: gtins([['ab#A1', [US12, US13]]]) }).inferred).toMatchObject([{ gtin: US13 }]);
  });
  it('takes one place among the partners to ask about, not two', () => {
    const r = partnerCandidates({
      items: [{ chain: 'marketin', code: 'm', name: TEA }],
      anchors: [{ chain: 'ab', code: '1', name: TEA, gtin: US12 }, { chain: 'masoutis', code: '2', name: TEA, gtin: US13 }],
    });
    expect(r).toHaveLength(1);
  });
});
