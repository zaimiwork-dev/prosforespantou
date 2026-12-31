import { describe, expect, it } from 'vitest';
import { collectPromotions, readWhole, toOfferItem, withUnavailable } from './ab.mjs';

const product = (code: number, extra: Record<string, unknown> = {}) => ({
  code, name: 'Μακαρόνια Νο6 500g', manufacturerName: 'MISKO', price: { value: 2, discountedPriceFormatted: '€1,50' },
  potentialPromotions: [{ promotionType: 'Price Promotion', endDate: '31/12/2026 20:59:00' }], ...extra,
});
const PAGES = 24;
const whole = (page: number, pages: number | null = PAGES) => ({
  products: Array.from({ length: 25 }, (_, i) => product(page * 100 + i)),
  pagination: pages == null ? null : { totalPages: pages, totalResults: pages * 50 },
});
const walk = (getPage: (page: number) => unknown, o: Record<string, unknown> = {}) =>
  collectPromotions({ getPage: async (page: number) => getPage(page), wait: async () => {}, log: () => {}, ...o });

describe('ΑΒ: did we see every page?', () => {
  it('every page answered: whole, also when ΑΒ hides everything on one of them', async () => {
    const all = await walk((p) => whole(p));
    expect([all.products.length, all.total, all.partial, all.warnings]).toEqual([600, 1200, false, []]);
    const hidden = await walk((p) => (p === 5 ? { ...whole(p), products: [] } : whole(p)));
    expect([hidden.products.length, hidden.partial, hidden.warnings]).toEqual([575, false, ['1 of 24 pages had no products.']]);
  });

  it('a page without a list is not an empty page', async () => {
    const r = await walk((p) => (p === 5 || p === 6 ? null : whole(p)));
    expect([r.products.length, r.partial]).toEqual([550, true]);
    expect(r.warnings[0]).toBe('Page 6 came without a list.');
  });

  it('no page count, a cut at the page cap and a LIMIT are partial', async () => {
    expect(await walk((p) => (p < 10 ? whole(p, null) : { products: [] }))).toMatchObject({ partial: true, products: { length: 250 } });
    expect(await walk((p) => whole(p), { maxPages: 20 })).toMatchObject({ partial: true, products: { length: 500 } });
    expect(await walk((p) => whole(p), { limit: 400 })).toMatchObject({ partial: true });
  });

  it('a list that grows while we read is read to its new end', async () => {
    const r = await walk((p) => whole(p, p < 10 ? 24 : 25));
    expect([r.products.length, r.partial]).toEqual([625, false]);
  });
});

describe('ΑΒ: one offer', () => {
  const until = (promos: unknown[]) => toOfferItem(product(1, { potentialPromotions: promos }))?.validUntil;
  const PRICE = { promotionType: 'Price Promotion', endDate: '31/12/2026 20:59:00' };

  it('a price above a thousand is not one euro', () => {
    expect(toOfferItem(product(1, { price: { value: 1499, discountedPriceFormatted: '€1.234,56' } }))).toMatchObject({ price: 1234.56, originalPrice: 1499 });
  });

  it('holds to the end of its last day in Athens; points that stop earlier do not end the price', () => {
    expect(until([PRICE])).toBe('2026-12-31T21:59:59.000Z');
    expect(until([{ promotionType: 'X Plus points for Y articles', title: '400 AB Plus πόντοι', endDate: '26/12/2026 20:59:00' }, PRICE])).toBe('2026-12-31T21:59:59.000Z');
    expect(until([{ ...PRICE, endDate: '28/12/2026 20:59:00' }, PRICE])).toBe('2026-12-28T21:59:59.000Z');
  });

  it('a date that is none is no date, and stops nothing', () => {
    for (const endDate of ['31/13/2026 20:59:00', '2026-12-31', '', null]) expect(until([{ ...PRICE, endDate }])).toBeUndefined();
  });
});

describe('ΑΒ: what is sold out online', () => {
  const said = (first: unknown[], all: unknown[], whole = true) => (withUnavailable(first, all, { whole }) as { chainItemcode: string; description: string | null }[]).map((it) => [it.chainItemcode, it.description]);
  it('stays on offer and says so; what stands in both lists is taken once, as it was', () => {
    expect(said([product(1)], [product(1), product(2, { available: true })])).toEqual([['1', null], ['2', 'Εξαντλημένο online']]);
  });
  it('the ordinary list was not read whole: it may only have slipped between two pages', () => {
    expect(said([product(1)], [product(1), product(2)], false)).toEqual([['1', null], ['2', null]]);
  });
  it('a list with items missing is read once more, and only once', async () => {
    const page = (codes: number[], total = 3) => ({ products: codes.map((c) => product(c)), pagination: { totalPages: 1, totalResults: total } });
    const read = async (...pages: unknown[]) => {
      let n = 0;
      const r = await readWhole({ getPage: async () => pages[n++], wait: async () => {}, log: () => {} });
      return [n, r.products.length, r.whole, r.partial];
    };
    expect(await read(page([1, 2, 3]))).toEqual([1, 3, true, false]);
    expect(await read(page([1, 2]), page([2, 3]))).toEqual([2, 3, true, false]);
    expect(await read(page([1, 2]), page([1, 2]))).toEqual([2, 2, false, false]);
    expect(await read(page([1, 2]), null)).toEqual([2, 2, false, false]);
  });
  it('an offer of the e-shop alone is over with the last piece', () => {
    const online = { potentialPromotions: [{ promotionType: 'Price Promotion', onlineOnly: true, endDate: '31/12/2026 20:59:00' }] };
    expect(said([], [product(3, online)])).toEqual([]);
    expect(said([], [product(3, online)], false)).toEqual([['3', 'Μόνο online']]);
  });
});
