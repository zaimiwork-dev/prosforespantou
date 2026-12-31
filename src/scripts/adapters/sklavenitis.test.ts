import { describe, expect, it } from 'vitest';
import { collectOffers, readItsPage } from './sklavenitis.mjs';

const card = (sku: number) => `
<div class="product extras-container"><div class="product__inner">
  <a href="/katigories/allantika/salamia/salami-${sku}/" class="product__title">Σαλάμι ${sku} 200g</a>
  <div class="priceContainer"><div class="priceProduct"><p class="priceContainer__price" data-price="2,10">2,10€</p></div></div>
</div></div>`;
const SIZE = 3;
const page = (list: number[], n: number, total: number | null = list.length) =>
  `${total == null ? '' : `<span class="seen">3</span> από <span class="remain">${total}</span> προϊόντα`}${list.slice((n - 1) * SIZE, n * SIZE).map(card).join('')}`;
const skus = (r: { items: { sku: string }[] }) => r.items.map((i) => Number(i.sku)).sort((a, b) => a - b);
const quiet = { wait: async () => {}, log: () => {} };
const ALL = [1000101, 1000102, 1000103, 1000104, 1000105, 1000106, 1000107, 1000108];

describe('collectOffers', () => {
  it('reads the whole list in one walk when nothing moves', async () => {
    let asked = 0;
    const r = await collectOffers({ ...quiet, getPage: async (n: number) => (asked++, page(ALL, n)) });
    expect(skus(r)).toEqual(ALL);
    expect(r.partial).toBe(false);
    expect(asked).toBe(3);
  });

  it('reads again when the list moved and an offer slipped through', async () => {
    // After page 1 the first offer sells out for a moment: the fourth slides to page 1.
    let asked = 0;
    const r = await collectOffers({
      ...quiet,
      getPage: async (n: number) => (++asked === 2 || asked === 3 || asked === 4 ? page(ALL.slice(1), n, 8) : page(ALL, n)),
    });
    expect(skus(r)).toEqual(ALL);
    expect(r.partial).toBe(false);
    expect(r.warnings).toEqual([]);
  });

  it('says partial when the store lists more than we can read', async () => {
    const r = await collectOffers({ ...quiet, getPage: async (n: number) => page(ALL, n, 12) });
    expect(skus(r)).toEqual(ALL);
    expect(r.partial).toBe(true);
    expect(r.warnings[0]).toContain('8 of the 12');
  });

  it('a limited read and a list without a total are not repeated, and end no offer', async () => {
    let asked = 0;
    const limited = await collectOffers({ ...quiet, limit: 2, getPage: async (n: number) => (asked++, page(ALL, n)) });
    expect([asked, limited.partial, limited.warnings]).toEqual([1, true, ['Stopped at LIMIT=2.']]);
    // Without a total a short page is the end, of the list or of what we can read.
    asked = 0;
    const unknown = await collectOffers({ ...quiet, getPage: async (n: number) => (asked++, page(ALL, n, null)) });
    expect([asked, unknown.partial]).toEqual([2, true]);
    expect(unknown.warnings[0]).toContain('did not say how many offers');
  });

  it('keeps the total of the first walk when a later one does not show it', async () => {
    let asked = 0;
    const r = await collectOffers({ ...quiet, getPage: async (n: number) => page(ALL, n, ++asked === 1 ? 12 : null) });
    expect(r).toMatchObject({ total: 12, partial: true, warnings: ['Read 8 of the 12 offers the store lists.'] });
  });
});

// Trimmed from the real page of 2026-12-31 (ΒΕΡΓΙΝΑ 6x330ml: sold out online, still on offer).
const itsPage = ({ offer = true, stock = 'OutOfStock' } = {}) => `<link rel="canonical" href="https://www.sklavenitis.gr/katigories/kava/mpires-milites/vergina-mpira-6x330ml-1480345/">
<script type="application/ld+json">{"offers":{"availability":"https://schema.org/${stock}","price":3.24}}</script>
<div class="productPage__info"><div class="priceContainer">
  ${offer ? '<p class="priceContainer__detail">Χαμηλότερη Τιμή 30 ημερών: 3,10€</p><p class="priceContainer__detail">Βασική Τιμή: 5,22€</p>' : ''}
  <div class="priceProduct"><p class="priceContainer__price ${offer ? 'offerPrice' : ''}" data-price="3,24">3,24€<span class="suffix">/τεμ.</span></p></div>
</div></div>
<div class="product"><div class="priceProduct"><p class="priceContainer__price offerPrice" data-price="1,00">1,00€</p></div></div>`;

describe('readItsPage', () => {
  it('the item\'s own price, not that of the cards below it', () => {
    expect(readItsPage(itsPage())).toEqual({ code: '1480345', soldOut: true, item: { price: 3.24, originalPrice: 5.22, offerType: 'strikethrough' } });
    expect(readItsPage(itsPage({ stock: 'InStock' }))).toMatchObject({ soldOut: false });
  });
  it('the regular price is no offer; a page of no item says nothing', () => {
    expect(readItsPage(itsPage({ offer: false }))).toMatchObject({ code: '1480345', item: null });
    expect(readItsPage('<div class="productPage__info"></div>')).toBeNull();
  });
});
