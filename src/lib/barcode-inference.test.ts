import { describe, expect, it } from 'vitest';
import { inferBarcodes, type SameVerdict } from './barcode-inference.ts';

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
