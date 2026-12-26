import { describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/prisma.ts', () => ({ default: {} }));
import { barcodesOnPage, pagesToRead, readPageCodes } from './lidl-codes.mjs';

const block = (data: unknown) => `<script data-hid="x" type="application/ld+json">${JSON.stringify(data)}</script>`;
const page = (id: string, gtin13?: string | string[]) => `<html>${block({ '@type': 'BreadcrumbList' })}${block({ '@type': 'Product', sku: id, gtin13 })}</html>`;
const WATER = '5201627019962';

describe('barcodesOnPage', () => {
  it('the barcode of the product the page is about', () => {
    expect(barcodesOnPage(page('11000026', WATER), '11000026')).toEqual([WATER]);
    expect(barcodesOnPage(page('11000026', [WATER, '4335619258228']), '11000026')).toEqual([WATER, '4335619258228']);
    expect(barcodesOnPage(page('11000026', WATER), '11000027')).toEqual([]); // another product's page
  });
  it('never the store’s own code, nor a broken block', () => {
    expect(barcodesOnPage(page('1', ['20000026', '2101368000000', '5201627019963']), '1')).toEqual([]);
    expect(barcodesOnPage(`<script type="application/ld+json">{oops</script>${page('1', WATER)}`, '1')).toEqual([WATER]);
    expect(barcodesOnPage(page('1'), '1')).toEqual([]);
    expect(barcodesOnPage('', '1')).toEqual([]);
  });
});

describe('pagesToRead', () => {
  it('the ones never read first, then those read a month ago, the oldest first', () => {
    const read = { a: '2026-12-20', b: '2026-11-01', c: '2026-10-01' };
    expect(pagesToRead(['a', 'b', 'c', 'd'], read, '2026-12-24')).toEqual(['d', 'c', 'b']);
    expect(pagesToRead(['a', 'b', 'c', 'd'], read, '2026-12-24', 2)).toEqual(['d', 'c']);
  });
});

describe('readPageCodes', () => {
  const products = ['1', '2', '3'].map((id) => ({ productId: id, canonicalPath: `/p/x/p${id}` }));
  const wait = () => Promise.resolve();
  it('keeps a barcode only when the page has one, and remembers every page it read', async () => {
    const pages: Record<string, string> = { 1: page('1', WATER), 2: page('2', [WATER, '4335619258228']), 3: page('3') };
    const r = await readPageCodes(products, { gone: '2026-06-01', other: '2026-12-01' }, '2026-12-24', { page: async (p: { productId: string }) => pages[p.productId], wait });
    expect([...r.found]).toEqual([['1', WATER]]);
    expect(r.memory).toEqual({ other: '2026-12-01', 1: '2026-12-24', 2: '2026-12-24', 3: '2026-12-24' });
    expect(r.stats).toMatchObject({ due: 3, read: 3, one: 1, several: 1, none: 1, failed: 0, stopped: null });
  });
  it('asks again tomorrow for a page that failed, and stops when Lidl refuses', async () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ productId: String(i), canonicalPath: `/p/x/p${i}` }));
    const calls: string[] = [];
    const r = await readPageCodes(many, {}, '2026-12-24', { page: async (p: { productId: string }) => { calls.push(p.productId); throw new Error('HTTP 403'); }, wait });
    expect(calls).toHaveLength(5);
    expect(r.memory).toEqual({});
    expect(r.stats).toMatchObject({ read: 0, failed: 5, stopped: 'HTTP 403' });
  });
});
