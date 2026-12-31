import { describe, expect, it } from 'vitest';
import { collectOffers, fillFromDepartments, readItsPage } from './mymarket.mjs';
import { walkDepartments } from '../lib/mymarket-departments.mjs';

const card = (id: number, price = '<span class="teaser-display-price"><span class="teaser-display-price-whole">2</span><span class="teaser-display-price-fraction">10</span></span>') => `
<article data-id="x${id}" data-product="${id}" data-google-analytics-item-value="${JSON.stringify({ id: `ga${id}`, name: `Σαλάμι ${id} 200gr`, price: '2.1', brand: 'B', category: 'C1' }).replace(/"/g, '&quot;')}">
  <div data-add-to-cart-variant-value="${id}">
    <div class="selling-unit-row is-on-offer">${price}</div>
    <div class="offer-note">SUPER ΤΙΜΗ</div>
  </div>
</article>`;
const SIZE = 35;
const ALL = Array.from({ length: 120 }, (_, i) => i + 1); // three full pages and one of 15
const page = (n: number, { list = ALL, total = ALL.length as number | null, but = {} as Record<number, number[]> } = {}) =>
  `${total == null ? '' : `<span class="current-page">35 από τα ${total} προϊόντα</span>`}${(but[n] ?? list.slice((n - 1) * SIZE, n * SIZE)).map((id) => card(id)).join('')}`;
const quiet = { wait: async () => {}, log: () => {} };
/** Reads the shop `shop` answers with, and says which pages were asked for. */
const read = async (shop: (n: number) => string, more = {}) => {
  const asked: number[] = [];
  const r = await collectOffers({ ...quiet, ...more, getPage: async (n: number) => { asked.push(n); return shop(n); } });
  return { ...r, asked, offers: r.cards.length };
};
const gone = (n: number): never => { throw new Error(`page ${n} HTTP 404`); };

describe('collectOffers', () => {
  it('reads as many pages as the store says it has', async () => {
    expect(await read((n) => page(n))).toMatchObject({ asked: [1, 2, 3, 4], offers: 120, total: 120, partial: false });
    // The last page is full: no further one is asked for.
    expect(await read((n) => page(n, { list: ALL.slice(0, 70), total: 70 }))).toMatchObject({ asked: [1, 2], offers: 70, partial: false });
  });

  it('a page with a card too few in the middle is not the end', async () => {
    expect(await read((n) => page(n, { but: { 2: ALL.slice(35, 69) } }))).toMatchObject({ asked: [1, 2, 3, 4], offers: 119, partial: false });
  });

  it('a list that breaks off is partial: it must end no offer', async () => {
    const r = await read((n) => page(n, { total: 400, but: { 3: [], 4: [], 5: [], 6: [] } }));
    expect(r).toMatchObject({ asked: [1, 2, 3, 4, 5], offers: 70, partial: true });
    expect(r.warnings).toEqual(['Read 70 of the 400 products the store lists.']);
    expect(await read((n) => (n === 3 ? gone(n) : page(n)))).toMatchObject({ offers: 70, partial: true });
    expect((await read((n) => { if (n === 2) throw new Error('page 2 HTTP 503'); return page(n); })).warnings[0]).toBe('Page 2 failed (page 2 HTTP 503).');
  });

  it('a few products that sell out while we read do not make it partial', async () => {
    expect(await read((n) => (n === 4 ? gone(n) : page(n, { list: ALL.slice(0, 105), total: 106 })))).toMatchObject({ offers: 105, partial: false, warnings: [] });
  });

  it('without a stated total a short page is the end, but nothing says it was the end of the list', async () => {
    expect(await read((n) => page(n, { total: null }))).toMatchObject({ asked: [1, 2, 3, 4], offers: 120, partial: true });
    // One card too few on page 2 looks just the same: 69 of 120 are read, more than the half the pipeline asks for.
    const r = await read((n) => page(n, { total: null, but: { 2: ALL.slice(35, 69) } }));
    expect(r).toMatchObject({ asked: [1, 2], offers: 69, partial: true });
    expect(r.warnings).toEqual(['The store did not say how many products it lists; 69 were read.']);
    expect(await read(gone)).toMatchObject({ offers: 0, partial: true });
  });

  it('a limited reading stops when it has enough, and ends no offer', async () => {
    expect(await read((n) => page(n), { limit: 10 })).toMatchObject({ asked: [1], partial: true, warnings: ['Stopped at LIMIT=10.'] });
    // Not even when it read most of the list (LIMIT=4000 of 6,187 did, until 2026-12-25).
    expect(await read((n) => page(n), { limit: 100 })).toMatchObject({ offers: 105, partial: true });
  });

  it('pages without products between others are not «a few that sold out»', async () => {
    // Three empty answers of 177 pages: 98.3 % is read.
    const list = Array.from({ length: 6187 }, (_, i) => i + 1);
    const r = await read((n) => page(n, { list, total: 6187, but: { 50: [], 51: [], 90: [] } }));
    expect(r).toMatchObject({ offers: 6082, partial: true, warnings: ['3 page(s) in the middle of the list came without products.'] });
    // The last page may well be empty: its one product sold out.
    expect(await read((n) => page(n, { total: 121, but: { 4: [] }, list: ALL.slice(0, 105) }))).toMatchObject({ partial: true });
    expect(await read((n) => page(n, { total: 106, but: { 4: [] }, list: ALL.slice(0, 105) }))).toMatchObject({ offers: 105, partial: false });
  });

  it('cards that are there but cannot be read mean a changed page, not ended offers', async () => {
    // The shop renames the price of half its cards; they are by the kilo, so no other price is trusted.
    const changed = (n: number) => page(n).replace(/(data-product="\d*[02468]"[^>]*?) 200gr([\s\S]*?)teaser-display-price"/g, '$1$2new-price-box"');
    const r = await read(changed);
    expect(r).toMatchObject({ offers: 60, partial: true, warnings: ['Only 60 of 120 cards could be read: did the shop change them?'] });
  });
});

describe('fillFromDepartments', () => {
  const tree = '<h2><a href="/offers">Προσφορές</a></h2><h2><a href="/a">Α</a></h2><h2><a href="/b">Β</a></h2>';
  const links = '<a href="?page=2">2</a>';
  const shop = (broken = false) => async (url: string) => {
    if (url.includes('categories-tree')) return tree;
    const u = new URL(url);
    const n = Number(u.searchParams.get('page'));
    if (u.pathname === '/a') return links + page(n, { list: ALL.slice(0, 60) });
    if (broken) throw new Error('HTTP 502');
    return links + page(n, { list: ALL.slice(60) });
  };
  const walkOf = (broken?: boolean) => (o: object) => walkDepartments({ ...o, ...quiet, getHtml: shop(broken) } as never);
  // Page 2 repeats ten products of page 1, so ten others never come.
  const shortList = () => read((n) => page(n, { but: { 2: ALL.slice(25, 60) } }));

  it('completes a list that repeats products and leaves others out', async () => {
    const list = await shortList();
    expect(list).toMatchObject({ offers: 110, partial: true, readWell: true });
    const whole = await fillFromDepartments(list as never, { walk: walkOf() as never, log: () => {} });
    expect(whole).toMatchObject({ partial: false, warnings: [] });
    expect(whole.cards).toHaveLength(120);
  });

  it('adds what a list that looks whole left out, and then needs the departments whole too', async () => {
    // The store says 119 and lists 119: nothing in the list tells that one is missing.
    const list = await read((n) => page(n, { list: ALL.slice(0, 119), total: 119 }));
    expect(list).toMatchObject({ offers: 119, partial: false, readWell: true });
    const whole = await fillFromDepartments(list as never, { walk: walkOf() as never, log: () => {} });
    expect(whole).toMatchObject({ partial: false, warnings: [] });
    expect(whole.cards).toHaveLength(120);
    expect(await fillFromDepartments(list as never, { walk: walkOf(true) as never, log: () => {} })).toMatchObject({ partial: true });
  });

  // The store lists them among its offers, but the card does not say yet what the offer is.
  const unsigned = (html: string, ids: number[]) => ids.reduce((h, id) => h.replace(card(id), card(id).replace(' is-on-offer', '').replace('SUPER ΤΙΜΗ', '')), html);

  it('products listed without an offer sign are not shown, and do not make a whole reading partial', async () => {
    const list = await read((n) => unsigned(page(n), [3, 40, 41, 90, 110]));
    expect(list).toMatchObject({ offers: 115, partial: false, readWell: true });
    const out = await fillFromDepartments(list as never, { walk: (async () => ({ problems: [] })) as never, log: () => {} });
    expect(out).toMatchObject({ partial: false, warnings: [] });
    expect(out.cards).toHaveLength(115);
  });

  it('products that neither the list nor the departments show make it partial, and it says how many', async () => {
    const list = await shortList(); // 110 of 120
    const out = await fillFromDepartments(list as never, { walk: (async () => ({ problems: [] })) as never, log: () => {} });
    expect(out).toMatchObject({ partial: true, warnings: ['Read 110 of the 120 products the store lists.'] });
    // Those without a sign fill no gap: 110 are read, five of them without.
    const blank = await read((n) => unsigned(page(n, { but: { 2: ALL.slice(25, 60) } }), [3, 40, 41, 90, 110]));
    expect(await fillFromDepartments(blank as never, { walk: (async () => ({ problems: [] })) as never, log: () => {} }))
      .toMatchObject({ partial: true, warnings: ['Read 110 of the 120 products the store lists.'] });
  });

  // /b said 3 pages when the reading began; its page 3 answers 404.
  const shrinking = (pagesAfter: number) => {
    const asked: string[] = [];
    const getHtml = async (url: string) => {
      const u = new URL(url);
      if (u.pathname !== '/b') return shop()(url);
      const n = Number(u.searchParams.get('page'));
      asked.push(String(n));
      if (n === 3) throw Object.assign(new Error('page 3 HTTP 404'), { status: 404 });
      const last = asked.filter((p) => p === '1').length > 1 ? pagesAfter : 3;
      return `<a href="?page=${last}">${last}</a>` + page(n, { list: ALL.slice(60) });
    };
    return { asked, walk: (o: object) => walkDepartments({ ...o, ...quiet, getHtml } as never) };
  };

  it('a department that got shorter while it was read is whole, and its last page is read again', async () => {
    const list = await shortList();
    const { asked, walk } = shrinking(2);
    const out = await fillFromDepartments(list as never, { walk: walk as never, log: () => {} });
    expect(out).toMatchObject({ partial: false, warnings: [] });
    expect(out.cards).toHaveLength(120);
    expect(asked).toEqual(['1', '2', '3', '1', '2']);
  });

  it('a page that is missing while the department still names it, or names far fewer, is a broken read', async () => {
    const list = await shortList();
    for (const after of [3, 1]) {
      const out = await fillFromDepartments(list as never, { walk: shrinking(after).walk as never, log: () => {} });
      expect(out.partial).toBe(true);
      expect(out.warnings.join(' ')).toContain('HTTP 404');
    }
  });

  it('stays partial when a department comes back empty', async () => {
    const list = await read((n) => page(n, { list: ALL.slice(0, 119), total: 119 }));
    const getHtml = async (url: string) => (url.includes('/b?') ? '<html></html>' : shop()(url));
    const walk = (o: object) => walkDepartments({ ...o, ...quiet, getHtml } as never);
    const out = await fillFromDepartments(list as never, { walk: walk as never, log: () => {} });
    expect(out.partial).toBe(true);
    expect(out.warnings).toEqual(['Β returned 0 products.']);
  });

  it('stays partial when a department breaks off, and is not for a page that failed', async () => {
    const half = await fillFromDepartments((await shortList()) as never, { walk: walkOf(true) as never, log: () => {} });
    expect(half.partial).toBe(true);
    expect(half.warnings.join(' ')).toContain('HTTP 502');
    expect((await read((n) => { if (n === 3) throw new Error('page 3 HTTP 500'); return page(n); })).readWell).toBe(false);
  });
});

// Trimmed from the real page of 2026-12-31 (Μακρής Γραβιέρα: sold out online, on offer until 7/1).
const itsPage = ({ stock = 'Δεν υπάρχει απόθεμα', was = '<div class="measure-label-wrapper"><span class="line-through">21,45€</span> <span>Αρχ. τιμή κιλού</span></div>', note = '<div class="offer-note product-offer-note offer-note--message">-3,00€</div>', badge = '<div class="badge-full-label"> Σε προσφορά από 14/12/2026 έως 07/01/2027. </div>' } = {}) => `
<h1> Μακρής Γραβιέρα Καυτερά Πιπέρια </h1>${badge}<span>Κωδικός: 130564</span>
<div data-controller="add-to-cart google-analytics" data-add-to-cart-variant-value="169158">
  <div class="selling-unit-row gap-![9px]">
    <span class="product-display-price"><span class="product-display-price-currency">€</span><span class="product-display-price-whole">18</span><span class="product-display-price-fraction">45</span></span>
    <span class="text-[10px]">Τελ. τιμή κιλού</span>
  </div>${note}<span> ${stock} </span>
  ${was}<div class="measure-label-wrapper"><span>18,45€</span> <span>Τελ. τιμή κιλού</span></div>
</div>
<article data-id="x7"><div data-add-to-cart-variant-value="7"><div class="selling-unit-row"><span class="teaser-display-price"><span class="teaser-display-price-whole">1</span></span></div></div></article>`;

describe('readItsPage', () => {
  const now = new Date('2026-12-31T03:00:00Z');
  it('the price, the days and that none is left', () => {
    expect(readItsPage(itsPage(), now)).toMatchObject({ code: '169158', soldOut: true, item: { price: 18.45, originalPrice: 21.45, offerType: 'strikethrough', validUntil: '2027-01-07T21:59:59.000Z' } });
    expect(readItsPage(itsPage(), now)!.item!.description).toMatch(/Το κιλό$/);
    expect(readItsPage(itsPage({ stock: '' }), now)).toMatchObject({ soldOut: false });
  });
  it('days that are over are not repeated, and a plain price is no offer', () => {
    expect(readItsPage(itsPage(), new Date('2027-01-09T03:00:00Z'))!.item).not.toHaveProperty('validUntil');
    expect(readItsPage(itsPage({ note: '', badge: '', was: '' }), now)).toMatchObject({ code: '169158', item: null });
  });
  it('the home page is no page of an item', () => expect(readItsPage('<h1>My Market</h1>', now)).toBeNull());
});
