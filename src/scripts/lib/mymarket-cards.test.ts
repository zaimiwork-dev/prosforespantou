import { describe, expect, it } from 'vitest';
import { parseMyMarketCards } from './mymarket-cards.mjs';
import { toOfferItem } from '../adapters/mymarket.mjs';

// The price parts of real cards (mymarket.gr/offers, 2026-12-22).
type Card = { id: string; name: string; ga: number; big?: string; onOffer?: boolean; struck?: string; labels?: string[]; note?: string; dialog?: string; webOnly?: boolean };
const card = ({ id, name, ga, big, onOffer, struck, labels = [], note, dialog = '', webOnly }: Card) => `
<article data-id="x${id}" data-google-analytics-item-value="${JSON.stringify({ id: `ga${id}`, name, price: String(ga), brand: 'B', category: 'C1', category2: 'C2', category3: 'C3' }).replace(/"/g, '&quot;')}">
  <picture><source srcset="//cdn.mymarket.gr/images/styles/medium/${id}.jpg 1x"><img src="//cdn.mymarket.gr/images/styles/medium/${id}.jpg"></picture>
  ${dialog ? `<dialog>${dialog}</dialog>` : ''}
  <div data-add-to-cart-variant-value="${id}">
    ${big ? `<div class="selling-unit-row ${onOffer ? 'is-on-offer' : ''}"><span class="teaser-display-price"><span class="teaser-display-price-currency">€</span>
      <span class="teaser-display-price-whole">${big.split(',')[0]}</span><span class="teaser-display-price-fraction">${big.split(',')[1]}</span></span>
      ${struck ? `<span class="teaser-list-price line-through">${struck}€</span>` : ''}</div>` : ''}
    ${labels.map((l) => `<div class="measure-label-wrapper"><span>${l.split(' ')[0]}</span> <span>${l.split(' ').slice(1).join(' ')}</span></div>`).join('')}
    ${note ? `<div class="offer-note">${note}</div>` : '<div class="offer-note offer-note--placeholder">-</div>'}
  </div>
  ${webOnly ? '<div class="teaser-meta-row"><span class="teaser-meta-item"><div class="teaser-badge teaser-badge--web-only text-center z-10">WEB ONLY</div><span class="teaser-meta-tooltip">Web Only</span></span></div>' : ''}
</article>`;
const one = (c: Card) => parseMyMarketCards(card(c))[0];

const GOUDA: Card = { id: '1', name: 'Adoro Creamy Gouda Φρατζόλα Τιμή Κιλού', ga: 1.745, big: '6,98', labels: ['11,68€ Βασική τιμή', '6,98€ Τιμή κιλού', '5,95€ Χαμηλότερη τιμή 30 ημερών'], note: 'SUPER ΤΙΜΗ' };
const FETA: Card = { id: '2', name: 'Φέτα Αχαΐας Π.Ο.Π. Δοχείο Τιμή Κιλού', ga: 2.995, big: '11,98', labels: ['13,49€ Βασική τιμή', '11,98€ Τιμή κιλού'], note: 'SUPER ΤΙΜΗ' };

describe('parseMyMarketCards', () => {
  it('food by weight: the price and the regular price are per kilo, not the 250 g of the analytics field', () => {
    expect(one(GOUDA)).toMatchObject({ sku: '1', price: 6.98, perKilo: true, basePrice: 11.68, lowest30: 5.95, onOffer: true, note: 'SUPER ΤΙΜΗ', imageUrl: 'https://cdn.mymarket.gr/images/styles/medium/1.jpg' });
    expect(one({ id: '3', name: 'Ossobuco Μοσχάρι Ολλανδίας Γάλακτος Με Οστό', ga: 5.5475, big: '15,85', labels: ['15,85€ Τιμή κιλού'], note: 'SUPER ΤΙΜΗ' }))
      .toMatchObject({ price: 15.85, perKilo: true, basePrice: null, onOffer: true });
    expect(one({ id: '4', name: 'Στήθος Λάπα Βοείου Γερμανίας Άνευ Οστού', ga: 2.9225, big: '11,69', labels: ['13,19€ Αρχ. τιμή κιλού', '11,69€ Τελ. τιμή κιλού'], note: 'ΠΡΟΣΦΟΡΑ' }))
      .toMatchObject({ price: 11.69, perKilo: true, basePrice: 13.19 });
  });

  it('reads each card from its own markup, not from the other products of the promotion', () => {
    const list = parseMyMarketCards(card({ ...FETA, dialog: card(GOUDA) }) + card(GOUDA));
    expect(list.map((c) => [c.sku, c.price])).toEqual([['2', 11.98], ['1', 6.98]]);
  });

  it('a pack: the kilo price is only its label', () => {
    expect(one({ id: '5', name: 'ΦΑΓΕ Τρικαλινό Ελαφρύ Φέτες 200gr', ga: 3.18, big: '3,18', onOffer: true, labels: ['4,54€ Βασική τιμή', '15,90€ Τιμή κιλού', '3,40€ Χαμηλότερη τιμή 30 ημερών'], note: 'SUPER ΤΙΜΗ' }))
      .toMatchObject({ price: 3.18, perKilo: false, basePrice: 4.54, lowest30: 3.4 });
    expect(one({ id: '6', name: 'ΝΟΥΝΟΥ Family Γάλα 3,6% Λιπαρά 1,5lt', ga: 2.21, big: '2,21', onOffer: true, struck: '2,95', labels: ['1,97€ Αρχ. τιμή λίτρου', '1,47€ Τελ. τιμή λίτρου', '2,95€ Αρχ. τιμή', '2,21€ Τελ. τιμή'], note: '-25%' }))
      .toMatchObject({ price: 2.21, perKilo: false, basePrice: 2.95 });
  });

  it('«1+1»: one piece costs what it always did, the price of the set is not its «before» price', () => {
    expect(one({ id: '7', name: 'Green Cola 1,5lt', ga: 1.57, big: '1,57', onOffer: true, struck: '3,14', labels: ['1,05€ Αρχ. τιμή λίτρου', '0,52€ Τελ. τιμή λίτρου', '3,14€ Αρχ. τιμή σετ (1,57€ X 2)', '1,57€ Τελ. τιμή σετ'], note: '1+1 Δώρο' }))
      .toMatchObject({ price: 1.57, basePrice: null, isSet: true, onOffer: true, note: '1+1 Δώρο' });
  });

  it('a price above a thousand is not one euro', () => {
    expect(one({ id: '11', name: 'Τηλεόραση OLED 65"', ga: 1099, big: '1.099,00', onOffer: true, labels: ['1.299,00€ Βασική τιμή', '1.099,00€ Χαμηλότερη τιμή 30 ημερών'], note: 'SUPER ΤΙΜΗ' }))
      .toMatchObject({ price: 1099, basePrice: 1299, lowest30: 1099 });
  });

  it('no offer sign = not on offer; no price it can trust = no card', () => {
    expect(one({ id: '8', name: 'Αλάτι 500gr', ga: 0.4, big: '0,40' })).toMatchObject({ price: 0.4, onOffer: false, note: null });
    expect(one({ id: '9', name: 'Αλάτι 500gr', ga: 0.4 })).toMatchObject({ price: 0.4 });
    expect(one({ id: '10', name: 'Τομάτες Ελληνικές Τιμή Κιλού', ga: 0.6417 })).toBeUndefined();
  });
});

describe('«WEB ONLY»: sold by the e-shop, on no shelf (2026-12-24)', () => {
  const BRUSH: Card = { id: '30', name: 'Oral-B Pro 2000 Επαναφορτιζόμενη Ηλεκτρική Οδοντόβουρτσα', ga: 4.99, big: '4,99', onOffer: true, labels: ['74,99€ Βασική τιμή', '4,99€ Τελ. τιμή', '41,24€ Χαμηλότερη τιμή 30 ημερών'], note: 'SUPER ΤΙΜΗ', webOnly: true };
  it('is said on the card and is not a price of the till', () => {
    expect(one(BRUSH)).toMatchObject({ price: 4.99, basePrice: 74.99, webOnly: true });
    expect(toOfferItem(one(BRUSH))).toMatchObject({ price: 4.99, originalPrice: 74.99, description: 'Μόνο online', offerType: 'online' });
    expect(toOfferItem(one({ ...BRUSH, note: '1+1 Δώρο' })).description).toBe('Μόνο online · 1+1 Δώρο');
    expect(toOfferItem(one({ ...BRUSH, note: '-20%' })).description).toBe('Μόνο online');
  });
  it('every other card stays as it was', () => {
    expect(one({ ...BRUSH, webOnly: false }).webOnly).toBe(false);
    expect(toOfferItem(one({ ...BRUSH, webOnly: false }))).toMatchObject({ description: 'SUPER ΤΙΜΗ', offerType: 'strikethrough' });
  });
});

describe('what is in the pack', () => {
  const bars: Card = { id: '20', name: 'Healthy Habits Bars Μέλι 4τεμ 35gr', ga: 3.52, big: '3,52', labels: ['4,69€ Βασική τιμή', '25,14€ Τιμή κιλού'], note: 'SUPER ΤΙΜΗ' };
  it('comes from the kilo or litre price the store prints', () => {
    expect(one(bars).pack).toBe('4x35gr');
    expect(toOfferItem(one(bars)).description).toBe('SUPER ΤΙΜΗ · 4x35gr');
    expect(toOfferItem(one({ ...bars, note: '-25%' })).description).toBe('4x35gr');
    expect(one({ id: '21', name: 'Θερισό Νερό Ecosix 1.5lt', ga: 1.69, big: '1,69', labels: ['0,19€ Τιμή λίτρου'], note: 'SUPER ΤΙΜΗ' }).pack).toBe('6x1.5lt');
  });
  it('is not repeated when the name is right, and a «1+1» is measured as the set it is', () => {
    expect(one({ ...bars, name: 'Τορτίγια 6τεμ 140gr' }).pack).toBeNull();
    const cola = one({ id: '22', name: 'Green Cola 1,5lt', ga: 1.57, big: '1,57', onOffer: true, labels: ['1,05€ Αρχ. τιμή λίτρου', '0,52€ Τελ. τιμή λίτρου', '3,14€ Αρχ. τιμή σετ (1,57€ X 2)', '1,57€ Τελ. τιμή σετ'], note: '1+1 Δώρο' });
    expect(cola.pack).toBeNull();
    expect(toOfferItem(cola).description).toBe('1+1 Δώρο');
  });
});

describe('My Market offer', () => {
  it('says «Το κιλό» beside its sticker, and drops a sticker the before price already says', () => {
    expect(toOfferItem(one(GOUDA))).toMatchObject({ price: 6.98, originalPrice: 11.68, description: 'SUPER ΤΙΜΗ · Το κιλό', offerType: 'strikethrough', chainItemcode: '1' });
    expect(toOfferItem(one({ ...FETA, note: 'ΠΡΟΣΦΟΡΑ' })).description).toBe('Το κιλό');
    expect(toOfferItem(one({ ...FETA, note: '-20%' })).description).toBe('Το κιλό');
    expect(toOfferItem(one({ id: '7', name: 'Green Cola 1,5lt', ga: 1.57, big: '1,57', note: '1+1 Δώρο' }))).toMatchObject({ originalPrice: null, description: '1+1 Δώρο', offerType: 'mono' });
  });
});
