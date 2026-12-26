import { describe, expect, it } from 'vitest';
import { agreedGtin, gtinForms, isUniversalGtin } from './gtin.ts';

describe('isUniversalGtin', () => {
  it('refuses all-zero placeholders', () => {
    expect(isUniversalGtin('0000000000000')).toBe(false);
    expect(isUniversalGtin('00000000000000')).toBe(false);
  });

  it('accepts makers\' barcodes', () => {
    expect(isUniversalGtin('5449000345172')).toBe(true); // Fanta 4x500ml
    expect(isUniversalGtin('4006000229591')).toBe(true); // Nivea
    expect(isUniversalGtin('0070177050610')).toBe(true); // Twinings (padded UPC)
    expect(isUniversalGtin('96385074')).toBe(true); // EAN-8
    expect(isUniversalGtin('00070177050610')).toBe(true); // GTIN-14 with a leading 0
  });

  it('rejects in-store codes', () => {
    expect(isUniversalGtin('2101368000000')).toBe(false); // deli counter, as stored (weight in the digits)
    expect(isUniversalGtin('2969232000000')).toBe(false); // loose produce, as stored
    expect(isUniversalGtin('2101368000003')).toBe(false); // prefix 2 even with a valid check digit
    expect(isUniversalGtin('2969232000005')).toBe(false);
    expect(isUniversalGtin('0236000291456')).toBe(false); // padded UPC 2 (weight)
    expect(isUniversalGtin('20123451')).toBe(false); // EAN-8 2: restricted
    expect(isUniversalGtin('00123457')).toBe(false); // EAN-8 0: restricted
  });

  it('rejects a wrong check digit, non-digits and odd lengths', () => {
    expect(isUniversalGtin('5449000345173')).toBe(false);
    expect(isUniversalGtin('54490003451A2')).toBe(false);
    expect(isUniversalGtin('5449000')).toBe(false);
    expect(isUniversalGtin(null)).toBe(false);
    expect(isUniversalGtin('')).toBe(false);
  });
});

describe('one number, several spellings (2026-12-25)', () => {
  it('a private code stays private however many zeros stand before it', () => {
    for (const code of ['21011337', '000021011337', '0000021011337', '00000021011337']) expect(isUniversalGtin(code), code).toBe(false);
    for (const code of ['236000291456', '0236000291456', '00236000291456']) expect(isUniversalGtin(code), code).toBe(false);
    expect(isUniversalGtin('92101368000006')).toBe(false); // a carton of the deli code 210136800000
  });

  it('a maker\'s barcode stays one in every spelling', () => {
    for (const code of ['54492387', '000054492387', '0000054492387', '00000054492387']) expect(isUniversalGtin(code), code).toBe(true);
    for (const code of ['070177050610', '0070177050610', '00070177050610']) expect(isUniversalGtin(code), code).toBe(true);
    expect(isUniversalGtin('95449000345175')).toBe(true); // 14 real digits
  });

  it('has one agreed spelling: 8 digits, 13, or 14 with a real leading digit', () => {
    for (const code of ['54492387', '000054492387', '0000054492387', '00000054492387']) expect(agreedGtin(code)).toBe('54492387');
    for (const code of ['070177050610', '0070177050610', '00070177050610']) expect(agreedGtin(code)).toBe('0070177050610');
    expect(agreedGtin('5449000345172')).toBe('5449000345172');
    expect(agreedGtin('95449000345175')).toBe('95449000345175');
  });

  it('leaves alone what is not a barcode', () => {
    for (const code of ['', 'G1', '5449000', '123456789', '0000000000000', '00123457']) expect(agreedGtin(code)).toBe(code);
  });

  it('lists every spelling, the asked one first', () => {
    expect(gtinForms('0000054492387')).toEqual(['0000054492387', '54492387', '000054492387', '00000054492387']);
    expect(gtinForms('54492387')).toEqual(['54492387', '0000054492387', '000054492387', '00000054492387']);
    expect(gtinForms('070177050610')).toEqual(['070177050610', '0070177050610', '00070177050610']);
    expect(gtinForms('5449000345172')).toEqual(['5449000345172', '05449000345172']);
    expect(gtinForms('95449000345175')).toEqual(['95449000345175']);
  });

  it('never finds anything else by a private code', () => {
    expect(gtinForms('0000021011337')).toEqual(['0000021011337']);
    expect(gtinForms('21011337')).toEqual(['21011337']);
  });
});
