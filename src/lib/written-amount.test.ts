import { describe, expect, it } from 'vitest';
import { amountsAsNumbers, packsForAmount, writtenAmount } from './written-amount';
import { parseQuery } from './search-query';

const litre = (price: number, value: number) => ({ price, unit: { value, per: 'λίτρο' } });
const kilo = (price: number, value: number) => ({ price, unit: { value, per: 'κιλό' } });

describe('amounts on a shopping list (tester 2026-12-22)', () => {
  it('reads kilos and litres, in numbers or words', () => {
    expect(writtenAmount('γάλα φρέσκο 2 λίτρα')).toEqual({ value: 2, per: 'λίτρο' });
    expect(writtenAmount('δύο κιλά πατάτες')).toEqual({ value: 2, per: 'κιλό' });
    expect(writtenAmount('γάλα 1,5lt')).toEqual({ value: 1.5, per: 'λίτρο' });
    expect(writtenAmount('ενάμισι κιλό κιμά')).toEqual({ value: 1.5, per: 'κιλό' });
  });
  it('says nothing for less than one, for grams, or for a plain line', () => {
    for (const t of ['μισό κιλό φέτα', 'φέτα 400gr', 'γάλα', '3 γάλατα', 'pampers 5', 'κόκα κόλα 6x330ml']) expect(writtenAmount(t)).toBeNull();
  });
  it('turns the amount into packs of the offer picked', () => {
    expect(packsForAmount('γάλα φρέσκο 2 λίτρα', litre(1.54, 1.54))).toBe(2);
    expect(packsForAmount('γάλα 2 λίτρα', litre(2.8, 1.4))).toBe(1);
    expect(packsForAmount('2 κιλά πατάτες', kilo(1.05, 1.05))).toBe(2);
    expect(packsForAmount('3 κιλά πατάτες', kilo(3.15, 1.05))).toBe(1);
  });
  it('leaves it to the shopper when it is not a whole number of packs, or another unit', () => {
    expect(packsForAmount('2 λίτρα γάλα', litre(2.21, 1.47))).toBeNull(); // 1,5 lt
    expect(packsForAmount('1 κιλό κιμά', kilo(5.55, 13.88))).toBeNull(); // 400 g
    expect(packsForAmount('2 κιλά γιαούρτι', litre(2, 2))).toBeNull();
    expect(packsForAmount('2 λίτρα γάλα', { price: 2, unit: null })).toBeNull();
  });
  it('the search reads them as sizes, not as words', () => {
    for (const [q, word, n] of [['μισό κιλό φέτα', 'φετα', { value: '0.5', unit: 'kg' }], ['δύο λίτρα γάλα', 'γαλα', { value: '2', unit: 'l' }], ['ένα τέταρτο ζαμπόν', 'ζαμπον', { value: '250', unit: 'g' }], ['μισόκιλο φέτα', 'φετα', { value: '0.5', unit: 'kg' }]] as const) {
      const p = parseQuery(q);
      expect(p.words.map((w) => w.text), q).toEqual([word]);
      expect(p.numbers, q).toEqual([n]);
    }
  });
});

describe('packs by their word (persona test r9, 2026-12-31)', () => {
  it('«εξάδα», «δωδεκάδα» are a pack of so many', () => {
    expect(amountsAsNumbers('αυγα εξαδα')).toBe('αυγα 6 τεμ');
    expect(amountsAsNumbers('μια ντουζινα αυγα')).toBe('μια 12 τεμ αυγα');
    expect(amountsAsNumbers('νερα δωδεκαδα')).toBe('νερα 12 τεμ');
    expect(amountsAsNumbers('εβδομαδα')).toBe('εβδομαδα');
  });
});
