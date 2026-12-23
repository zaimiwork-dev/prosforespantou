import { describe, expect, it } from 'vitest';
import { daysOf, pagesOfReading } from './dm-leaflet-reading.mjs';
import { toItems } from './dm-leaflet-items.mjs';

// What Claude wrote down of a leaflet that was only pictures (23–28/11).
const reading = {
  headers: [{ page: 1, dates: 'ΑΠΟ ΔΕΥΤΕΡΑ 23/11 ΕΩΣ ΣΑΒΒΑΤΟ 28/11' }, { page: 2, dates: 'ΑΠΟ ΔΕΥΤΕΡΑ 23/11 ΕΩΣ ΣΑΒΒΑΤΟ 28/11' }, { page: 5, dates: 'ΜΟΝΟ ΠΕΜΠΤΗ 26/11 ΚΑΙ ΠΑΡΑΣΚΕΥΗ 27/11' }],
  offers: [
    { page: 1, name: 'ΜΕΛΙΣΣΑ μακαρόνια', size: '500γρ', price: 0.89, oldPrice: 1.19, perUnit: 1.78, perUnitOf: 'κιλό', priceFor: 'item', photo: [0.1, 0.1, 0.4, 0.4], sure: true },
    { page: 1, name: 'Θολό ρύζι', size: '500γρ', price: 1.5, sure: false },
    { page: 1, name: 'AGRINO ρύζι', size: '500γρ', price: 1.5, perUnit: 3, perUnitOf: 'κιλό', sure: false },
    { page: 2, name: 'Μήλα', price: 1.29, priceFor: 'kg', photo: [0.9, 0.1, 0.4, 0.4] },
    { page: 2, name: 'Τυρόπιτα', size: '200γρ', price: 1.1, note: 'Η ΠΡΟΣΦΟΡΑ ΙΣΧΥΕΙ ΣΤΑ ΚΑΤΑΣΤΗΜΑΤΑ ΠΟΥ ΔΙΑΘΕΤΟΥΝ ΦΟΥΡΝΟ' },
    { page: 2, name: 'Ψωμί', size: '400γρ', price: 0.8, note: 'μόνο με την κάρτα' },
    { page: 3, name: 'Κέικ', size: '400γρ', price: 1.8, note: 'ΘΕΛΕΙ ΜΟΝΟ ΖΕΣΤΑΜΑ' },
    { page: 4, name: 'Ελιές', size: '250γρ', price: 1.2 },
  ],
};

describe("Claude's reading of a leaflet", () => {
  it('reads the days as they are printed', () => {
    expect(daysOf('ΑΠΟ ΔΕΥΤΕΡΑ 23/11 ΕΩΣ ΣΑΒΒΑΤΟ 28/11')).toEqual({ range: true, days: [{ day: 'δευτερα', date: '23/11' }, { day: 'σαββατο', date: '28/11' }] });
    expect(daysOf('Πέμπτη 26/11 & Παρασκευή 27/11')).toMatchObject({ range: false });
    expect(daysOf('ΠΡΟΣΦΟΡΕΣ')).toBeNull();
  });

  const pages = pagesOfReading(reading, 8);
  it('becomes pages like the ones the program reads', () => {
    expect(pages).toHaveLength(8);
    expect(pages[0].offers[0]).toMatchObject({ price: 0.89, oldPrice: 1.19, per: 'one', unit: { per: 'kilo', value: 1.78 }, photo: [0.1, 0.1, 0.4, 0.4] });
    expect(pages[1].offers[0]).toMatchObject({ per: 'kilo', photo: null }); // its box is off the page
    expect(pages[2].days).toEqual(pages[1].days); // page 2 lies beside it
    expect(pages[3].days).toEqual(daysOf(reading.headers[2].dates)); // beside page 5
    expect(pages[7].days).toEqual(pages[0].days); // what most pages print
  });

  it('leaves out what the reader was not sure of, unless the price per kilo proves it', () => {
    expect(pages[0].offers).toHaveLength(2);
    expect(pages[0].left).toEqual([{ page: 1, price: 1.5, why: 'the reader was not sure', seen: 'Θολό ρύζι' }]);
  });

  it('makes the same offers as a leaflet the program reads', () => {
    const r = toItems([pages], { now: new Date('2026-11-24T08:00:00Z') });
    expect(r.items.map((i: { name: string; description: string | null }) => [i.name, i.description])).toEqual([
      ['ΜΕΛΙΣΣΑ μακαρόνια 500γρ', null], ['AGRINO ρύζι 500γρ', null], ['Μήλα (το κιλό)', 'Το κιλό'], ['Τυρόπιτα 200γρ', 'Καταστήματα με φούρνο'], ['Κέικ 400γρ', null],
    ]);
    expect(r.later).toBe(1); // the olives: 26 and 27 November
    expect(r.left.map((l: { why: string }) => l.why)).toEqual(['the reader was not sure', 'a condition we have no words for: «μονο με την καρτα»']);
  });
});
