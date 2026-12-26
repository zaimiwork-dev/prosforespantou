import { describe, expect, it } from 'vitest';
import { euros, wholeNumber } from './greek-number.mjs';

// What stood in adapters/ab, lib/sklavenitis-cards and lib/mymarket-cards until 2026-12-25.
const before = (s: string) => {
  const m = s.replace(/\s/g, '').match(/(\d+(?:[.,]\d+)?)/);
  return m ? parseFloat(m[1].replace(',', '.')) : null;
};

describe('euros', () => {
  it('reads the thousands: 1.234,56 € was 1,23 €', () => {
    expect(before('1.234,56€')).toBe(1.234);
    expect(euros('1.234,56€')).toBe(1234.56);
    expect(euros('€1.099,00')).toBe(1099);
    expect(euros('12.345,60 €')).toBe(12345.6);
  });

  it('every other price reads as before', () => {
    const wraps = [(p: string) => p, (p: string) => `${p}€`, (p: string) => `€${p}`, (p: string) => `Τελική τιμή ${p} € /τεμ.`, (p: string) => ` ${p}€ / κιλό `];
    for (let cents = 1; cents < 130000; cents += 37) {
      const price = (cents / 100).toFixed(2);
      for (const p of [price, price.replace('.', ',')]) for (const w of wraps) expect(euros(w(p))).toBe(before(w(p)));
    }
    for (const t of ['1.745', '5.5475', '0.6417', '3', '3€', '1,99€ X 2', '0,01€/τεμ.', '', 'χωρίς τιμή']) expect(euros(t)).toBe(before(t));
    expect([euros(null), euros(undefined), euros(2.5)]).toEqual([null, null, 2.5]);
  });
});

describe('wholeNumber', () => {
  it('a count of products', () => {
    expect(wholeNumber('5.276 προϊόντα')).toBe(5276);
    expect(wholeNumber('από τα 12 προϊόντα')).toBe(12);
    expect(wholeNumber('1.234.567')).toBe(1234567);
    expect([wholeNumber('προϊόντα'), wholeNumber(null)]).toEqual([null, null]);
  });
});
