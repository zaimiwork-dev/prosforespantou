import { describe, expect, it } from 'vitest';
import { loadItemPrices, loadShelfListPrices, type ListPricesReader } from './list-prices';

const NOW = new Date('2026-12-25T10:00:00Z');
const day = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
type Reading = { chainItemcode: string | null; price: number; recordedAt: Date };

// One My Market record holding the 500g and the 1kg packet.
const ITEMS = [
  { supermarket: 'mymarket', chainItemcode: 'small', productId: 'p', itemName: 'Μακαρόνια Νο6 500g', product: { name: 'Μακαρόνια Νο6 500g', barcode: null } },
  { supermarket: 'mymarket', chainItemcode: 'big', productId: 'p', itemName: 'Μακαρόνια Νο6 1kg', product: { name: 'Μακαρόνια Νο6 500g', barcode: null } },
];
const reader = (readings: Reading[]): ListPricesReader => ({
  product: { findMany: async () => [{ id: 'p', name: 'Μακαρόνια Νο6 500g' }] },
  discount: { findMany: async () => [] },
  chainProductMapping: { findMany: async ({ where }) => (where.OR ? ITEMS.filter((m) => where.OR.some((w: { chainItemcode: string }) => w.chainItemcode === m.chainItemcode)) : ITEMS) },
  priceSnapshot: { findMany: async () => readings.map((r) => ({ productId: 'p', supermarket: 'mymarket', lastSeenAt: day(0), ...r })) },
  ingestRun: { findMany: async () => [{ chain: 'mymarket', source: 'catalog', finishedAt: day(0), scrapedItems: 9000, healthOk: true }] },
  comparisonVerdict: { findMany: async () => [] },
});
const ownPrice = async (readings: Reading[]) =>
  (await loadItemPrices(reader(readings), [{ chain: 'mymarket', code: 'small' }], NOW))['mymarket#small'].points.map((p) => p.price);

describe("loadItemPrices: the item's own regular price", () => {
  it('is not a newer reading that may be of another packet on the same record', async () => {
    expect(await ownPrice([
      { chainItemcode: 'small', price: 2, recordedAt: day(30) },
      { chainItemcode: 'big', price: 3.9, recordedAt: day(30) },
      { chainItemcode: null, price: 4.5, recordedAt: day(5) },
    ])).toEqual([2]);
  });

  it('is a reading without a code when nothing else is on the record', async () => {
    expect(await ownPrice([{ chainItemcode: null, price: 2.1, recordedAt: day(5) }])).toEqual([2.1]);
  });
});

describe('loadShelfListPrices: a list line at a regular price', () => {
  it('has the price of its own store today', async () => {
    const got = await loadShelfListPrices(reader([{ chainItemcode: 'small', price: 2, recordedAt: day(30) }]), [{ chain: 'mymarket', code: 'small' }], NOW);
    expect(got).toEqual({ 'mymarket:small': { chain: 'mymarket', price: 2, live: true, elsewhere: [] } });
  });
  it('is absent when its store shows no price for it, so the list keeps the one it has', async () => {
    expect(await loadShelfListPrices(reader([]), [{ chain: 'mymarket', code: 'small' }], NOW)).toEqual({});
  });
});
