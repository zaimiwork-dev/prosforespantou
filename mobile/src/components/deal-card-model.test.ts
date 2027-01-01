import { describe, expect, it } from 'vitest';
import { spokenCard } from './deal-card-model';

const plain = (s: string) => s.replace(/\u00a0/g, ' ');
const deal = { name: 'ΝΟΥΝΟΥ Family Γάλα 3,6% 1lt', title: 'ΝΟΥΝΟΥ Family Γάλα 3,6%', size: '1lt', price: 1.2, originalPrice: 1.5, percent: 20, sticker: null, atUsual: false };

describe('spokenCard', () => {
  it('says the size, both prices and the discount', () => {
    expect(plain(spokenCard(deal, 'Μασούτης'))).toBe('ΝΟΥΝΟΥ Family Γάλα 3,6%, 1lt, 1,20 € από 1,50 €, έκπτωση 20%, Μασούτης');
  });
  it('says the store’s own words when there is no old price, and the other lines', () => {
    const d = { ...deal, size: 'Με Lidl Plus · 1lt', originalPrice: null, percent: null, sticker: '1+1 Δώρο' };
    expect(plain(spokenCard(d, 'Lidl', [null, '1,20 €/λίτρο', undefined])))
      .toBe('ΝΟΥΝΟΥ Family Γάλα 3,6%, Με Lidl Plus · 1lt, 1,20 €, 1+1 Δώρο, Lidl, 1,20 €/λίτρο');
  });
});
