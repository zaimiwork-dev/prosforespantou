import { describe, expect, it } from 'vitest';
import { countOf, offersIn, storesWithOffers } from './count';

const chains = [{ id: 'ab', offers: 700 }, { id: 'lidl', offers: 200 }, { id: 'discountmarkt', offers: 0 }];

describe('counts on the home', () => {
  it('says one and many', () => {
    expect(countOf(1, 'προϊόν', 'προϊόντα')).toBe('1 προϊόν');
    expect(countOf(1204, 'προσφορά', 'προσφορές')).toBe('1.204 προσφορές');
  });
  it('counts the stores the offers come from', () => {
    expect(storesWithOffers(chains, null)).toBe(2);
    expect(storesWithOffers(chains, ['ab', 'discountmarkt'])).toBe(1);
  });
  it('counts every store when nothing is counted yet', () => {
    expect(storesWithOffers(chains.map((c) => ({ ...c, offers: 0 })), null)).toBe(3);
    expect(storesWithOffers([], ['ab', 'lidl'])).toBe(2);
  });
  it('counts a category in the shopper’s stores', () => {
    const c = { offers: 300, byChain: { ab: 40, lidl: 9 } };
    expect(offersIn(c)).toBe(300);
    expect(offersIn(c, ['lidl', 'discountmarkt'])).toBe(9);
    expect(offersIn({ offers: 300 }, ['lidl'])).toBe(300);
  });
});
