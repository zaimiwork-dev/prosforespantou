import { describe, expect, it } from 'vitest';
import { attachByName, barcodePairs, BY_NAME, normalizeItemName, MAX_ITEMS_PER_BARCODE_PER_STORE, staleAttachments } from './barcode-links';

describe('normalizeItemName', () => {
  it('ignores case, accents, punctuation and unit spellings', () => {
    expect(normalizeItemName('ΤΟΣΤΑΚΙ Λουκάνικα Ριγανάτα 320γρ.')).toBe(normalizeItemName('Tostaki λουκανικα ριγανατα 320 gr'.replace('Tostaki', 'τοστακι')));
    expect(normalizeItemName('Άλτις Ελαιόλαδο 1lt')).toBe(normalizeItemName('ΑΛΤΙΣ ελαιολαδο 1 L'));
    expect(normalizeItemName('Γάλα 1,5% 1λτ')).toBe('γαλα 1_5 1l');
    expect(normalizeItemName('Σαπούνι 4 τεμ.')).toBe(normalizeItemName('σαπουνι 4τεμαχια'));
  });
  it('keeps what tells products apart', () => {
    expect(normalizeItemName('Γάλα 1lt')).not.toBe(normalizeItemName('Γάλα 2lt'));
    expect(normalizeItemName('Lacta 85g')).not.toBe(normalizeItemName('Lacta Φουντούκι 85g'));
  });
});

describe('attachByName', () => {
  const items = [
    { chain: 'masoutis', code: 'm1', name: 'Φρεσκούλης Σαλάτα Μεσογειακή 150γρ.' },
    { chain: 'masoutis', code: 'm2', name: 'Lacta 85g' },
    { chain: 'masoutis', code: 'm3', name: 'Lacta 85g' }, // two items share the name
    { chain: 'ab', code: 'a1', name: 'Φρεσκούλης Σαλάτα Μεσογειακή 150g' },
  ];
  it('attaches on an exact name within the same store only', () => {
    const got = attachByName([
      { id: 'w1', chain: 'masoutis', name: 'ΦΡΕΣΚΟΥΛΗΣ Σαλάτα Μεσογειακή 150 gr', barcode: '5201', chainItemcode: null },
    ], items);
    expect([...got]).toEqual([['w1', 'm1']]);
  });
  it('skips names two store items share, and names that carry two barcodes', () => {
    const got = attachByName([
      { id: 'w2', chain: 'masoutis', name: 'Lacta 85γρ', barcode: '111', chainItemcode: null },
      { id: 'w3', chain: 'ab', name: 'Φρεσκούλης Σαλάτα Μεσογειακή 150g', barcode: '222', chainItemcode: null },
      { id: 'w4', chain: 'ab', name: 'Φρεσκούλης Σαλάτα Μεσογειακή 150 γρ', barcode: '333', chainItemcode: null },
    ], items);
    expect(got.size).toBe(0);
  });
  it('leaves listings that already know their item code alone, and never crosses stores', () => {
    const got = attachByName([
      { id: 'b1', chain: 'masoutis', name: 'Lacta 85g', barcode: '1', chainItemcode: 'm2' },
      { id: 'w5', chain: 'lidl', name: 'Φρεσκούλης Σαλάτα Μεσογειακή 150g', barcode: '5', chainItemcode: null },
    ], items);
    expect(got.size).toBe(0);
  });
});

// Wolt sent «Μύδια» with its own barcode in November and with Jack Daniel's in
// December: scanning the whisky showed Σκλαβενίτης' mussels (2027-01-01).
describe('what a name brought before', () => {
  const mussels = [{ chain: 'sklavenitis', code: '1221435', name: 'Μύδια Ψίχα Εισαγωγής 450g' }];
  const wolt = (id: string, barcode: string, chainItemcode: string | null, matchedVia: string | null = chainItemcode && BY_NAME) =>
    ({ id, chain: 'sklavenitis', name: 'Μύδια Ψίχα Εισαγωγής 450g', barcode, chainItemcode, matchedVia });
  it('a second barcode is not attached by name', () => {
    expect(attachByName([wolt('w1', '5203172012214', '1221435'), wolt('w2', '5099873089798', null)], mussels).size).toBe(0);
  });
  it('the same one is, and a barcode the store itself gave is no obstacle', () => {
    expect([...attachByName([wolt('w1', '5203172012214', '1221435'), wolt('w2', '5203172012214', null)], mussels)]).toEqual([['w2', '1221435']]);
    expect([...attachByName([wolt('s1', '5203172012214', '1221435', 'store-search'), wolt('w2', '5203172012221', null)], mussels)]).toEqual([['w2', '1221435']]);
  });
  // ΑΒ writes no «Light»: its Light and its classic 6x330ml have one name.
  it('is taken back when two items share the name', () => {
    const cola = (code: string) => ({ chain: 'ab', code, name: 'COCA COLA Αναψυκτικό Cola Κουτί 6x330ml' });
    const row = { id: 'w1', chain: 'ab', name: 'Coca-Cola 6x330ml', barcode: '5449000283900', chainItemcode: '7092490', matchedVia: BY_NAME };
    expect(staleAttachments([row], [cola('7092490')])).toEqual([]);
    expect(staleAttachments([row], [cola('7092490'), cola('7092439')])).toEqual(['w1']);
    expect(staleAttachments([{ ...row, matchedVia: 'store-search' }], [cola('7092490'), cola('7092439')])).toEqual([]);
  });
});

describe('barcodePairs', () => {
  const it_ = (chain: string, code: string) => ({ chain, code, name: `${chain} ${code}` });
  it('pairs items of different stores sharing a barcode, once each', () => {
    const pairs = barcodePairs([
      { item: it_('ab', 'a1'), barcode: 'G1' },
      { item: it_('masoutis', 'm1'), barcode: 'G1' },
      { item: it_('bazaar', 'b1'), barcode: 'G1' },
      { item: it_('ab', 'a1'), barcode: 'G1' }, // same item seen twice
      { item: it_('ab', 'a2'), barcode: 'G2' }, // alone
    ]);
    expect(pairs.map((p) => `${p.a.chain}-${p.b.chain}:${p.barcode}`).sort()).toEqual(['ab-bazaar:G1', 'ab-masoutis:G1', 'masoutis-bazaar:G1'].sort());
  });
  it('never pairs within a store, and ignores a barcode spread over too many items of one store', () => {
    const many = Array.from({ length: MAX_ITEMS_PER_BARCODE_PER_STORE + 1 }, (_, i) => ({ item: it_('ab', `x${i}`), barcode: 'BAD' }));
    expect(barcodePairs([...many, { item: it_('lidl', 'l1'), barcode: 'BAD' }])).toEqual([]);
    expect(barcodePairs([{ item: it_('ab', 'a1'), barcode: 'G' }, { item: it_('ab', 'a2'), barcode: 'G' }])).toEqual([]);
  });
});

describe('one number in two spellings (2026-12-25)', () => {
  const [US12, US13] = ['070177050610', '0070177050610'];
  it('pairs the two stores that write it differently', () => {
    const pairs = barcodePairs([
      { item: { chain: 'ab', code: 'a1', name: 'Twinings Earl Grey 50g' }, barcode: US12 },
      { item: { chain: 'masoutis', code: 'm1', name: 'Twinings Τσάι Earl Grey 50γρ.' }, barcode: US13 },
    ]);
    expect(pairs).toMatchObject([{ a: { code: 'a1' }, b: { code: 'm1' }, barcode: US13 }]);
  });
  it('a name that carries both spellings carries one barcode', () => {
    const listing = (id: string, barcode: string) => ({ id, chain: 'ab', name: 'Twinings Earl Grey 50g', barcode, chainItemcode: null });
    const got = attachByName([listing('w1', US12), listing('w2', US13)], [{ chain: 'ab', code: 'a1', name: 'Twinings Earl Grey 50gr' }]);
    expect([...got]).toEqual([['w1', 'a1'], ['w2', 'a1']]);
  });
});
