import { describe, expect, it } from 'vitest';
import { expiryInfo } from '@shared/expiry-label';
import { holdsLine, packLine } from './page-words';

const pack = (o: Partial<Parameters<typeof packLine>[0]>) => ({ name: 'Γιαούρτι', price: 3.75, size: '1kg', sticker: null, condition: null, unit: null, piece: null, ...o });

// Prices carry a no-break space before «€».
const line = (o: Partial<Parameters<typeof packLine>[0]>, explained = false) => packLine(pack(o), explained).replace(/\u00a0/g, ' ');

describe('packLine', () => {
  it('a kilo or a litre does not repeat the price', () => {
    expect(line({ unit: { value: 3.75, per: 'κιλό' } })).toBe('1kg');
    expect(line({ size: 'Με Lidl Plus · Το κιλό', price: 0.69, unit: { value: 0.69, per: 'κιλό' } })).toBe('Με Lidl Plus · Το κιλό');
    expect(line({ size: '250g', price: 5.08, unit: { value: 20.32, per: 'κιλό' } })).toBe('250g · 20,32 €/κιλό');
  });
  it('the unit stays when the size does not say what the price is for', () => {
    expect(line({ size: null, unit: { value: 3.75, per: 'κιλό' } })).toBe('3,75 €/κιλό');
    expect(line({ size: 'Μόνο online', unit: { value: 3.75, per: 'κιλό' } })).toBe('Μόνο online · 3,75 €/κιλό');
    expect(line({ size: '11kg', price: 3.75, unit: { value: 3.75, per: 'κιλό' } })).toBe('11kg · 3,75 €/κιλό');
  });
  it('pieces: the count only when nothing else gives it', () => {
    expect(line({ name: 'Μπύρα', size: '6x330ml', price: 4.2, piece: { units: 6, value: 0.7 }, unit: { value: 2.12, per: 'λίτρο' } })).toBe('6x330ml · 0,70 €/τεμ. · 2,12 €/λίτρο');
    expect(line({ name: 'Μπύρα', size: '500ml', price: 5.28, piece: { units: 6, value: 0.88 } })).toBe('500ml · 6 τεμάχια, 0,88 €/τεμ.');
    expect(line({ name: 'Κρασί', size: '750ml', price: 10.1, sticker: '1 + 1 δώρο', piece: { units: 2, value: 5.05 }, unit: { value: 6.73, per: 'λίτρο' } })).toBe('750ml · 5,05 €/τεμ. με το δώρο · 6,73 €/λίτρο');
  });
  it('leaves out a condition that a sentence below explains', () => {
    const o = { size: 'Μόνο online · 132τεμ.', condition: 'Μόνο online', price: 23.27, unit: { value: 0.18, per: 'τεμ.' } };
    expect(line(o, true)).toBe('132τεμ. · 0,18 €/τεμ.');
    expect(line(o)).toBe('Μόνο online · 132τεμ. · 0,18 €/τεμ.');
  });
  it('never loses the card a price asks for', () => {
    const condition = 'Με ΑΒ Plus, εξαντλημένο online';
    expect(line({ size: `${condition} · 400g`, condition }, true)).toBe('Με ΑΒ Plus · 400g');
    expect(line({ size: condition, condition }, true)).toBe('Με ΑΒ Plus');
  });
});

describe('holdsLine', () => {
  const NOW = Date.parse('2027-01-01T12:00:00Z');
  const day = (n: number) => new Date(NOW + n * 864e5).toISOString();
  const says = (from: number, until: number | null, ended = false, datesFromSource = true) =>
    holdsLine(expiryInfo({ validFrom: day(from), validUntil: until === null ? null : day(until), updatedAt: day(0), datesFromSource }, NOW), ended);
  it('says until when, and louder in the last days', () => {
    expect(says(-3, 9)).toBe('Ισχύει έως 10/01/2027');
    expect(says(-3, 1)).toBe('Τελειώνει αύριο, έως 02/01/2027');
    expect(says(-3, 0)).toBe('Τελειώνει σήμερα');
  });
  it('an offer that has not started says so first', () => expect(says(2, 9)).toBe('Ξεκινά 03/01/2027, έως 10/01/2027'));
  it('a date we only assume is not shown', () => expect(says(-3, 9, false, false)).toBeNull());
  it('ended: its date only when it has passed', () => {
    expect(says(-9, -2, true)).toBe('Ίσχυε έως 30/12/2026');
    expect(says(-9, 6, true)).toBeNull();
  });
});
