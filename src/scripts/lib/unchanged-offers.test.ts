import { describe, expect, it, vi } from 'vitest';
import { pickUnchanged, saveUnchanged } from './unchanged-offers.mjs';

const STORE = 's1';
const item = (sku: string | null, price = 2, extra = {}) => ({ chainItemcode: sku, name: `Είδος ${sku}`, price, ...extra });
const row = (id: string, extra = {}) => ({ id, productId: 'p1', discountedPrice: 2, isActive: true, storeId: STORE, ...extra });
const ctx = (over = {}) => ({
  mappings: new Map([['1', { productId: 'p1', matchedVia: 'barcode' }]]),
  existing: new Map([['1', row('a')]]),
  storeId: STORE,
  barcodeOf: (i: { barcode?: string }) => i.barcode ?? null,
  inCatalog: new Set<string>(),
  sizeFits: () => true,
  ...over,
});
const ids = (items: unknown[], over = {}) => pickUnchanged(items, ctx(over)).map((p: { row: { id: string } }) => p.row.id);

describe('pickUnchanged', () => {
  it('takes the same SKU, product and price, still live', () => {
    expect(ids([item('1')])).toEqual(['a']);
    expect(ids([{ ...item('1'), chainItemcode: 1 }])).toEqual(['a']);
  });

  it.each([
    ['the price moved', [item('1', 1.99)], {}],
    ['the SKU is unknown', [item('9')], {}],
    ['there is no SKU', [item(null)], {}],
    ['the SKU is listed twice', [item('1'), item('1')], {}],
    ['it had ended', [item('1')], { existing: new Map([['1', row('a', { isActive: false })]]) }],
    ['the row hangs on another product', [item('1')], { existing: new Map([['1', row('a', { productId: 'p2' })]]) }],
    ['the row has no product', [item('1')], { existing: new Map([['1', row('a', { productId: null })]]) }],
    ['the pack size is in doubt', [item('1')], { sizeFits: () => false }],
  ])('leaves it to the one-by-one path when %s', (_why, items, over) => {
    expect(ids(items, over)).toEqual([]);
  });

  it('leaves an unproven link alone when the barcode belongs to a product', () => {
    const mappings = new Map([['1', { productId: 'p1', matchedVia: null }]]);
    const withCode = [item('1', 2, { barcode: '5201' })];
    expect(ids(withCode, { mappings, inCatalog: new Set(['5201']) })).toEqual([]);
    expect(ids(withCode, { mappings })).toEqual(['a']);
    // Already proven: the barcode has nothing to add.
    expect(ids(withCode, { inCatalog: new Set(['5201']) })).toEqual(['a']);
  });
});

describe('saveUnchanged', () => {
  const data = { productName: 'x', category: 'c', subcategory: null, discountedPrice: 2, originalPrice: null, discountPercent: null, offerType: 'mono',
    validFrom: new Date(0), validUntil: new Date(0), datesFromSource: false, imageUrl: null, description: null };

  it('writes 250 at a time and reports only what the database wrote', async () => {
    const rows = Array.from({ length: 600 }, (_, i) => ({ id: `id${i}`, productId: 'p', data }));
    const query = vi.fn(async (_sql: string, batchIds: string[]) => batchIds.filter((id) => id !== 'id3').map((id) => ({ id })));
    const written = await saveUnchanged({ $queryRawUnsafe: query }, rows, (_l: string, fn: () => unknown) => fn());
    expect(query.mock.calls.map((c) => c[1].length)).toEqual([250, 250, 100]);
    expect(written.size).toBe(599);
    expect(written.has('id3')).toBe(false);
    // The place in the lists is the nightly recompute's: written here it became «nothing».
    expect(query.mock.calls[0][0]).not.toContain('hot_score');
  });

  it('refuses a field nobody filled in', async () => {
    const rows = [{ id: 'a', productId: 'p', data: { ...data, category: undefined } }];
    await expect(saveUnchanged({ $queryRawUnsafe: vi.fn() }, rows, (_l: string, fn: () => unknown) => fn())).rejects.toThrow('has no category');
  });
});
