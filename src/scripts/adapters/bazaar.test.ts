import { describe, expect, it } from 'vitest';
import { extractItems } from './bazaar.mjs';

const card = (id: number, name: string, price: string | null) => `
  <div class="product-thumb" data-product-id="${id}">
    <h4><a href="/x">${name}</a></h4>${price ? `<span class="price-new">${price}</span><span class="price-old">2,40€</span>` : ''}
  </div>`;

describe('Bazaar offer page', () => {
  it('counts a card without a price, so a full page never reads as the last one', () => {
    const { items, cards } = extractItems(card(1, 'Γάλα 1lt', '1,90€') + card(2, 'Υφαντής Σαλάμι Αέρος', null));
    expect(items).toMatchObject([{ chainItemcode: '1', price: 1.9, originalPrice: 2.4 }]);
    expect(cards).toEqual(['1', '2']);
  });
});
