import { describe, expect, it } from 'vitest';
import { loadOffers, parsePrice, saysNoOffers, shortBeyondTolerance, walkListing } from './marketin-api.mjs';

// A listing of `n` items, 48 to a page. `unpriced`: items the shop counts and gives no price.
const card = (id: number, price = '1,99 €') => `<div class="product-item"><a class="product-thumb" href="/el-gr/trofima-x/${id}"><img src="/i/${id}.jpg"></a>
  <a class="product-ttl" href="/el-gr/trofima-x/${id}">Είδος ${id}</a><span class="new-price">${price}</span><button class="add-to-cart-btn" data-id="${id}"></button></div>`;
const listing = (n: number, { stated = n, unpriced = [] }: { stated?: number | null; unpriced?: number[] } = {}) => {
  const asked: number[] = [];
  return {
    asked,
    wait: async () => {},
    getPage: async (path: string) => {
      const page = Number(path.match(/pageno=(\d+)/)?.[1] ?? 1);
      asked.push(page);
      const ids = Array.from({ length: n }, (_, i) => i + 1).slice((page - 1) * 48, page * 48);
      return `${stated == null ? '' : `<script>x('iParam2=${stated}')</script>`}${ids.map((id) => card(id, unpriced.includes(id) ? '' : undefined)).join('')}`;
    },
  };
};

describe('Market In: did we see the whole list?', () => {
  it('an item without a price on page 3 does not hide the pages after it', async () => {
    const shop = listing(480, { unpriced: [100] });
    const r = await walkListing('/x', shop);
    expect([r.items.length, r.pages, r.complete]).toEqual([479, 10, false]);
    expect(shop.asked).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('offers: the stated number read is whole; one short, or no number at all, ends no offer', async () => {
    expect(await loadOffers('leaflet', listing(100))).toMatchObject({ complete: true, why: [], total: 100 });
    expect(await loadOffers('leaflet', listing(100, { unpriced: [100] }))).toMatchObject({ complete: false, why: ['Read 99 of the 100 offers the store lists.'] });
    expect(await loadOffers('leaflet', listing(480, { stated: null, unpriced: [100] }))).toMatchObject({ complete: false, items: { length: 143 } });
  });

  it('only the web-only list may be empty, and only when the shop says 0', async () => {
    const empty = await loadOffers('web', listing(0));
    expect([saysNoOffers('web', empty), saysNoOffers('leaflet', empty)]).toEqual([true, false]);
    expect(saysNoOffers('web', await loadOffers('web', listing(0, { stated: null })))).toBe(false);
    expect(saysNoOffers('web', await loadOffers('web', listing(0, { stated: 30 })))).toBe(false);
  });

  it('a department without a number may still be whole: the catalogue ends nothing', async () => {
    expect(await walkListing('/x', listing(60, { stated: null }))).toMatchObject({ complete: true, items: { length: 60 } });
  });
});

describe('Market In: prices', () => {
  it('reads the Greek ones and leaves out what it cannot read whole', () => {
    expect(['1,99 €', '4,89€ / κιλό', '1.234,56 €', '12 €'].map((t) => parsePrice(t)?.value)).toEqual([1.99, 4.89, 1234.56, 12]);
    expect(parsePrice('4,89€ / κιλό')?.perKilo).toBe(true);
    for (const t of ['12.50 €', '0,00 €', '', null]) expect(parsePrice(t)).toBeNull();
  });
});

describe('shortBeyondTolerance', () => {
  it('tolerates the 1-2 unreadable items seen on real nights', () => {
    expect(shortBeyondTolerance(346, 347)).toBe(false);
    expect(shortBeyondTolerance(114, 116)).toBe(false);
    expect(shortBeyondTolerance(541, 541)).toBe(false);
  });

  it('flags a real gap, and 1% on a large department', () => {
    expect(shortBeyondTolerance(98, 107)).toBe(true);
    expect(shortBeyondTolerance(0, 116)).toBe(true);
    expect(shortBeyondTolerance(495, 500)).toBe(false); // 5 of 500 = 1%
    expect(shortBeyondTolerance(494, 500)).toBe(true);
  });

  it('no stated total: nothing to compare', () => {
    expect(shortBeyondTolerance(10, null)).toBe(false);
  });
});
