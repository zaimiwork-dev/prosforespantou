import { describe, expect, it } from 'vitest';
import { fetchAllProducts } from './galaxias-api.mjs';

const items = (page: number, n = 100) => Array.from({ length: n }, (_, i) => ({ sku: String(page * 1000 + i) }));
// A shop of 10 pages; `answer` changes what one page says.
const walk = (answer: (page: number) => unknown[], o: Record<string, unknown> = {}) => fetchAllProducts({
  paceMs: 0, jitterMs: 0, log: () => {}, ...o,
  ask: async (q: string) => ({ products: { total_count: 1000, page_info: { total_pages: 10 }, items: answer(Number(q.match(/currentPage: (\d+)/)?.[1])) } }),
});

describe('Γαλαξίας: did we see the whole shop?', () => {
  it('every page answered: whole, also when the last one is short', async () => {
    const r = await walk((p) => items(p, p === 10 ? 37 : 100));
    expect([r.products.length, r.total, r.partial]).toEqual([937, 1000, false]);
  });

  it('pages without products in the middle end no offer', async () => {
    const r = await walk((p) => (p >= 4 && p <= 6 ? [] : items(p)));
    expect([r.products.length, r.partial]).toEqual([700, true]);
  });

  it('a page that fails and a walk that stops early are partial', async () => {
    expect(await walk((p) => { if (p === 7) throw new Error('HTTP 502'); return items(p); })).toMatchObject({ partial: true, products: { length: 900 } });
    expect(await walk((p) => items(p), { maxPages: 3 })).toMatchObject({ partial: true, products: { length: 300 } });
  });
});
