import { describe, expect, it } from 'vitest';
import { isUniversalGtin } from './gtin.ts';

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
