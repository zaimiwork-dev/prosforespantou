import { describe, expect, it } from 'vitest';
import { besideName, codeOf, isStoreCode, makeReader, SAME_AGAIN_AFTER_MS, typedCode } from './scan';

const ean13 = { type: 'ean13', data: '5201054017432' };
const other = { type: 'ean13', data: '5449000345172' };
const ean8 = { type: 'ean8', data: '96385074' };

describe('codeOf', () => {
  it('European and American barcodes', () => {
    expect(codeOf(ean13)).toBe('5201054017432');
    expect(codeOf(ean8)).toBe('96385074');
    expect(codeOf({ type: 'upc_a', data: '049000006346' })).toBe('049000006346');
    // iPhone: an American code comes as ean13 without its zero.
    expect(codeOf({ type: 'ean13', data: '049000006346' })).toBe('049000006346');
  });
  it('the short American code in full, with or without the camera doing it', () => {
    expect(codeOf({ type: 'upc_e', data: '04963406' })).toBe('049000006346');
    expect(codeOf({ type: 'upc_e', data: '049000006346' })).toBe('049000006346');
  });
  it('Android\'s second copy when the first is written another way', () => {
    expect(codeOf({ type: 'ean13', data: '5 201054 017432', raw: '5201054017432' })).toBe('5201054017432');
    expect(codeOf({ type: 'ean13', data: '5 201054 017432', raw: 'null' })).toBe(null);
  });
  it('nothing for a wrong read or another kind of code', () => {
    for (const data of ['5201054017433', '520105401742', 'https://example.gr', '', '00000000']) expect(codeOf({ type: 'ean13', data }), data).toBe(null);
    expect(codeOf({ type: 'upc_e', data: '96385074' })).toBe(null);
  });
});

describe('isStoreCode', () => {
  it('the scales and the own brands, not a maker\'s', () => {
    expect(isStoreCode('2101368000003')).toBe(true);
    expect(isStoreCode('20123451')).toBe(true);
    expect(isStoreCode('5201054017432')).toBe(false);
    expect(isStoreCode('049000006346')).toBe(false);
  });
});

describe('makeReader', () => {
  it('a long barcode is read at once, and then nothing until «Σκάναρε άλλο»', () => {
    const r = makeReader();
    expect(r.see(ean13, 0)).toBe('5201054017432');
    expect(r.see(ean13, 10)).toBe(null);
    expect(r.see(other, 5000)).toBe(null);
  });
  it('after «Σκάναρε άλλο» another product at once, the same one only a little later', () => {
    const r = makeReader();
    r.see(ean13, 0);
    r.next(10_000);
    expect(r.see(ean13, 10_500)).toBe(null);
    expect(r.see(other, 10_600)).toBe('5449000345172');
    const again = makeReader();
    again.see(ean13, 0);
    again.next(10_000);
    expect(again.see(ean13, 10_000 + SAME_AGAIN_AFTER_MS)).toBe('5201054017432');
  });
  it('a short one only when seen twice in a moment', () => {
    const r = makeReader();
    expect(r.see(ean8, 0)).toBe(null);
    expect(r.see(ean8, 400)).toBe('96385074');
    const slow = makeReader();
    expect(slow.see(ean8, 0)).toBe(null);
    expect(slow.see(ean8, 5000)).toBe(null);
    expect(slow.see(ean8, 5400)).toBe('96385074');
  });
  it('the short American one is short too', () => {
    const r = makeReader();
    expect(r.see({ type: 'upc_e', data: '04963406' }, 0)).toBe(null);
    expect(r.see({ type: 'upc_e', data: '04963406' }, 300)).toBe('049000006346');
  });
  it('half of a long one passing for a short one does not stop the long one', () => {
    const r = makeReader();
    expect(r.see(ean8, 0)).toBe(null);
    expect(r.see(ean13, 300)).toBe('5201054017432');
  });
  it('a wrong read changes nothing', () => {
    const r = makeReader();
    expect(r.see({ type: 'ean13', data: '5201054017433' }, 0)).toBe(null);
    expect(r.see(ean13, 1)).toBe('5201054017432');
  });
});

describe('typedCode', () => {
  it('the number as printed, with its gaps', () => {
    expect(typedCode('5 201054 017432')).toEqual({ code: '5201054017432' });
    expect(typedCode(' 9638-5074 ')).toEqual({ code: '96385074' });
    expect(typedCode('049000006346')).toEqual({ code: '049000006346' });
  });
  it('says what is wrong', () => {
    const problem = (t: string) => (typedCode(t) as { problem: string }).problem;
    expect(problem('')).toMatch(/κάτω από τις γραμμές/);
    expect(problem('γάλα')).toBe('Γράψε μόνο αριθμούς.');
    expect(problem('201054017432')).toMatch(/Το πρώτο είναι μόνο του/);
    expect(problem('5201054017433')).toMatch(/Κάποιο ψηφίο είναι λάθος/);
    expect(problem('520105')).toBe('Έγραψες 6 ψηφία. Τα barcode έχουν 13, τα μικρά 8.');
    expect(problem('5')).toMatch(/^Έγραψες 1 ψηφίο\./);
  });
});

describe('besideName', () => {
  it('only what the name does not say', () => {
    expect(besideName('COCA-COLA Αναψυκτικό 1lt', 'COCA COLA', '1lt')).toBe('');
    expect(besideName('Αναψυκτικό Zero 1 lt', 'Coca-Cola', '1lt')).toBe('Coca-Cola');
    expect(besideName('Λουμίδης Καφές', 'ΛΟΥΜΙΔΗΣ', '194 g')).toBe('194 g');
    expect(besideName('Φέτα ΠΟΠ', null, 'τιμή ανά κιλό')).toBe('τιμή ανά κιλό');
    expect(besideName('Μήλα', '-', null)).toBe('');
  });
  it('one size written two ways is said once', () => {
    expect(besideName('KitKat Γκοφρέτα Με Σοκολάτα Γάλακτος 41.5g', 'KIT KAT', '41,5g')).toBe('');
    expect(besideName('Καφές Φίλτρου 200gr', null, '200 γρ.')).toBe('');
    expect(besideName('Γάλα 1L', null, '1000ml')).toBe('');
    // Two different sizes: show it, the shopper should see it.
    expect(besideName('Γάλα 1L', null, '500ml')).toBe('500ml');
  });
});
