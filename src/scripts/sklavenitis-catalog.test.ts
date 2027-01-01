import { describe, expect, it } from 'vitest';
import { extractItems, readAisle } from './sklavenitis-catalog.mjs';

const card = (sku: number) => `
<div class="product extras-container"><div class="product__inner">
  <a href="/katigories/allantika/salamia/salami-${sku}/" class="product__title">Σαλάμι ${sku} 200g</a>
  <div class="priceContainer"><div class="priceProduct"><p class="priceContainer__price" data-price="2,10">2,10€</p></div></div>
</div></div>`;
const skus = (n: number, from = 1000100) => Array.from({ length: n }, (_, i) => from + i);
// The store's pages: 60 cards, and its own count of the aisle above them.
const store = (list: number[], total: number | null = list.length, size = 60) => (n: number) =>
  `${total == null ? '' : `<span class="seen">30</span> από <span class="remain">${total}</span> προϊόντα`}${list.slice((n - 1) * size, n * size).map(card).join('')}`;

async function read(page: (n: number) => string, more: Partial<Parameters<typeof readAisle>[0]> = {}) {
  let asked = 0;
  const r = await readAisle({ slug: 'allantika/salamia', wait: async () => {}, getPage: async (n: number) => (asked++, page(n)), ...more });
  return { ...r, asked };
}

describe('readAisle', () => {
  it('reads an aisle whole at 60 cards a page, says nothing, and asks for no page past the end', async () => {
    // 2026-12-30: 67 products on two pages were called «partial», and the night's reading a failure.
    for (const n of [31, 60, 67, 73, 117, 126, 200]) {
      const r = await read(store(skus(n)));
      expect(r).toMatchObject({ read: n, total: n, warnings: [], asked: Math.ceil(n / 60) });
    }
  });

  it('says partial when pages stop coming long before the end', async () => {
    const r = await read(store(skus(60), 126));
    expect(r.read).toBe(60);
    expect(r.warnings).toEqual(['allantika/salamia: read 60 of the 126 products the store lists; partial catalog.']);
  });

  it('says partial when the same page comes back again and again', async () => {
    const r = await read(() => store(skus(60), 300)(1));
    expect(r.asked).toBe(2);
    expect(r.warnings).toHaveLength(1);
  });

  it('says partial when the page cap cuts the aisle', async () => {
    expect((await read(store(skus(300)), { maxPages: 2 })).warnings).toHaveLength(1);
  });

  it('lets a few be missing: sold out while we read', async () => {
    expect((await read(store(skus(115), 117))).warnings).toEqual([]);
  });

  it('without a count, a short page is the last one', async () => {
    const r = await read(store(skus(12), null));
    expect(r).toMatchObject({ read: 12, total: null, warnings: [], asked: 1 });
  });

  it('stops where it is told to, and blames nobody', async () => {
    const r = await read(store(skus(200)), { onPage: () => false });
    expect(r).toMatchObject({ asked: 1, warnings: [] });
  });
});

describe('extractItems', () => {
  const fresh = (name: string, price: string, per: string, more = '') => `
<div class="product extras-container"><div class="product__inner">
  <a href="/katigories/freska-froyta-lachanika/lachanika/x-8430001/" class="product__title">${name}</a>${more}
  <div class="priceProduct"><p class="priceContainer__price" data-price="${price}">${price}€<span class="suffix">/${per}</span></p></div>
</div></div>`;

  it('says what a regular price buys, as the store prints it: a kilo, a piece, a tray', () => {
    expect(extractItems(fresh('Πατάτες Εγχώριες', '0,90', 'κιλό'), 'x')[0]).toMatchObject({ price: 0.9, baseline: true, unitInfo: 'Το κιλό', unitStated: true });
    expect(extractItems(fresh('Μαρούλι Εγχώριο', '0,80', 'τεμ.'), 'x')[0]).toMatchObject({ unitInfo: 'Το τεμάχιο' });
    const tray = '<p class="product__description">1 συσκευασία = περίπου 1,2kg</p><div class="priceAnagogis"><p class="priceContainer__price">3,63€<span class="suffix">/κιλό</span></p></div>';
    expect(extractItems(fresh('Κοτόπουλο Μπούτι', '4,36', 'συσκ.', tray), 'x')[0]).toMatchObject({ unitInfo: 'Συσκ. ~1,2kg' });
  });

  it('adds nothing where the name states the size', () => {
    expect(extractItems(card(1000100), 'x')[0]).not.toHaveProperty('unitInfo');
  });
});
