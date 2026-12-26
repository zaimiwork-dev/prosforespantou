import { describe, expect, it } from 'vitest';
import { abItemName, abSticker, priceDeal } from './ab-name.mjs';
import { unitPrice } from '../../lib/pack-info';

const kilo = (name: string, label2: string | null, brand: string | null = null) => ({
  name,
  manufacturerName: brand,
  price: { unitCode: 'kilogram', value: 7.95, supplementaryPriceLabel1: '8,83 €/ κιλ', supplementaryPriceLabel2: label2 },
});

describe('abItemName (persona r6: AB meat had no weight, no €/κιλό)', () => {
  it('adds the approximate weight of a by-the-kilo item', () => {
    const n = abItemName(kilo('Χοιρινό Μπούτι Άνευ Οστού Ελληνικό', '~900 γρ', 'EXCLUSIVE AB'));
    expect(n).toBe('EXCLUSIVE AB Χοιρινό Μπούτι Άνευ Οστού Ελληνικό ~900 γρ');
    expect(unitPrice(n, 7.95)).toEqual({ per: 'κιλό', value: 8.83 });
    expect(abItemName(kilo('Κοτόπουλο Ολόκληρο Βιολογικό', '~2,2 κιλ'))).toBe('Κοτόπουλο Ολόκληρο Βιολογικό ~2,2 κιλ');
  });

  it('leaves names alone otherwise', () => {
    // Already states a weight.
    expect(abItemName(kilo('Χοιρινό Σουβλάκι Νωπό 480g', '~480 γρ'))).toBe('Χοιρινό Σουβλάκι Νωπό 480g');
    // Sold by the piece: label2 is the pack («1 λιτ»), the name rule is unchanged.
    expect(abItemName({ name: 'Γάλα Πλήρες', manufacturerName: null, price: { unitCode: 'pieces', supplementaryPriceLabel2: '1 λιτ' } }))
      .toBe('Γάλα Πλήρες');
    // No usable weight.
    expect(abItemName(kilo('Μήλα Γκόλντεν', null))).toBe('Μήλα Γκόλντεν');
    expect(abItemName(kilo('Μήλα Γκόλντεν', '1 τεμ'))).toBe('Μήλα Γκόλντεν');
  });

  it('gives nothing while the store has not named the item yet («MISKO .», 12-25)', () => {
    expect(abItemName({ name: '.', manufacturerName: 'MISKO', price: { value: 1.2 } })).toBeNull();
    expect(abItemName({ name: '', manufacturerName: 'MISKO' })).toBeNull();
    expect(abItemName({ name: null, manufacturerName: null })).toBeNull();
    expect(abItemName({ name: '7UP 330ml', manufacturerName: null })).toBe('7UP 330ml');
  });
});

describe('abSticker (persona r6: «GROCERY BUY X GET Y FREE» on 68 cards)', () => {
  it('says the deal in Greek', () => {
    expect(abSticker({ promotionType: 'Grocery Buy X get Y free', title: '1 + 1 free', simplePromotionMessage: 'Προσφορά για όλους: 1 + 1 δώρο', qualifyingCount: 2, freeCount: 1 }))
      .toBe('1+1 Δώρο');
    expect(abSticker({ promotionType: 'Grocery Buy X get Y free', title: '2 + 1 free', qualifyingCount: 3, freeCount: 1 })).toBe('2+1 Δώρο');
    expect(abSticker({ promotionType: 'Buy X Get Percentage Off All Products', title: '-30% στα 2', qualifyingCount: 2 })).toBe('-30% στα 2');
    expect(abSticker({ promotionType: 'Grocery Multi-buy', title: 'Super Tιμή 1.99€', qualifyingCount: 1 })).toBe('Super Τιμή 1,99€');
  });

  it('uses the Greek message, or nothing, never an English type name', () => {
    expect(abSticker({ promotionType: 'Grocery Buy X get Y free', title: '1 + 1 free', simplePromotionMessage: 'Προσφορά για όλους: 1 + 1 δώρο' }))
      .toBe('1 + 1 δώρο');
    expect(abSticker({ promotionType: 'Price Promotion', title: 'Special price' })).toBeNull();
    expect(abSticker(null)).toBeNull();
  });
});

describe('priceDeal: a promotion only for holders of the card says so', () => {
  const price = (pr: { promotionType: string }) => pr.promotionType !== 'points';
  const all = { promotionType: 'Buy X Get Percentage Off All Products', simplePromotionMessage: 'Προσφορά για όλους: -20% στα 2' };
  const members = { promotionType: 'Grocery Buy X get Y free', simplePromotionMessage: 'Προσφορά μόνο για μέλη AB Plus: 1 + 1 δώρο' };
  const points = { promotionType: 'points', simplePromotionMessage: 'Προσφορά μόνο για μέλη AB Plus: 100 πόντοι' };
  it('one for everyone comes first', () => {
    expect(priceDeal([points, members, all], price)).toEqual({ deal: all, members: false });
    expect(priceDeal([points, members], price)).toEqual({ deal: members, members: true });
  });
  it('points are no price; a promotion without the words is for everyone', () => {
    expect(priceDeal([points], price)).toEqual({ deal: null, members: false });
    const silent = { promotionType: 'Price Promotion' };
    expect(priceDeal([silent], price)).toEqual({ deal: silent, members: false });
  });
});
