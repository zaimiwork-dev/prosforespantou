import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ db: {} as Record<string, unknown> }));
vi.mock('@sentry/nextjs', () => ({ withServerActionInstrumentation: (_n: string, _o: unknown, run: () => unknown) => run(), captureException: (e: unknown) => { throw e; } }));
vi.mock('@/lib/prisma', () => ({ default: new Proxy({}, { get: (_t, k) => h.db[k as string] }) }));

import { getPriceComparison } from '@/actions/get-price-comparison';
import { pairKeyOf } from './comparison-verdict';
import { loadListPrices, type ListPricesReader } from './list-prices';
import { loadRivals } from './store-comparison';

// The offer's page, the lists and the nightly count must name the same prices.
type Row = Record<string, unknown>;
const NOW = Date.now();
const day = (n: number) => new Date(NOW - n * 86_400_000);
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const flat = (v: unknown) => (v instanceof Date ? v.getTime() : v) as number;

// The part of Prisma's `where` these readers use, with SQL's rule that nothing equals null.
function fits(value: unknown, want: unknown): boolean {
  if (want === null) return value == null;
  if (want instanceof Date || typeof want !== 'object') return value != null && flat(value) === flat(want);
  return Object.entries(want as Row).every(([op, x]) => {
    if (op === 'not') return x === null ? value != null : value != null && flat(value) !== flat(x);
    if (value == null) return false;
    if (op === 'in') return (x as unknown[]).includes(value);
    if (op === 'notIn') return !(x as unknown[]).includes(value);
    if (op === 'gt') return flat(value) > flat(x);
    if (op === 'gte') return flat(value) >= flat(x);
    throw new Error(`the fake database does not know «${op}»`);
  });
}
function matches(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([k, c]) => {
    if (c === undefined) return true;
    if (k === 'AND') return ([] as Row[]).concat(c as Row[]).every((x) => matches(row, x));
    if (k === 'OR') return (c as Row[]).some((x) => matches(row, x));
    if (k === 'NOT') return !([] as Row[]).concat(c as Row[]).some((x) => matches(row, x));
    if (!(k in row)) throw new Error(`no column ${k}`);
    return fits(row[k], c);
  });
}
const table = (rows: Row[]) => ({
  findMany: async ({ where }: { where?: Row } = {}) => rows.filter((r) => matches(r, where)).map((r) => ({ ...r })),
  findUnique: async ({ where }: { where: Row }) => rows.find((r) => matches(r, where)) ?? null,
});

const CHAINS = ['ab', 'mymarket', 'masoutis', 'sklavenitis'];
type Case = { products: Row[]; items: Row[]; offers: Row[]; readings: Row[]; verdicts: Row[] };
function fill(c: Case) {
  const product = new Map(c.products.map((p) => [p.id, p]));
  h.db = {
    product: table(c.products),
    chainProductMapping: table(c.items),
    comparisonVerdict: table(c.verdicts),
    discount: table(c.offers.map((o) => ({
      isActive: true, validFrom: day(1), validUntil: day(-3), createdAt: day(1), updatedAt: day(0),
      originalPrice: 9, description: null, offerType: null, store: {}, product: product.get(o.productId) ?? null, ...o,
    }))),
    priceSnapshot: table(c.readings.map((r) => ({ kind: 'normal', lastSeenAt: day(0), ...r }))),
    ingestRun: table(CHAINS.map((chain) => ({ chain, source: 'catalog', finishedAt: day(0), scrapedItems: 9000, healthOk: true }))),
  };
}
const verdict = (a: { chain: string; code: string }, b: { chain: string; code: string }, v = 'same') =>
  ({ pairKey: pairKeyOf(a, b), chainA: a.chain, codeA: a.code, chainB: b.chain, codeB: b.code, verdict: v });

const NAME = 'Misko Μακαρόνια Νο6 500g';
const onPage = async (id: string) => (await getPriceComparison(id))
  .map((r) => `${r.supermarket}:${r.rowType === 'offer' ? r.discountedPrice : r.price}:${r.rowType}`).sort();
const inLists = async (id: string) => (await loadListPrices(h.db as ListPricesReader, [id]))[id].elsewhere.map((r) => `${r.chain}:${r.price}:${r.kind}`).sort();
const onCard = async (c: Case, id: string) => {
  const o = c.offers.find((x) => x.id === id) as Row & { id: string };
  const { rivals } = await loadRivals(h.db as ListPricesReader, [{
    key: id, offerId: id, productId: o.productId as string, productName: o.productName as string, supermarket: o.supermarket as string,
    chainItemcode: o.chainItemcode as string, discountedPrice: 1, barcode: (c.products.find((p) => p.id === o.productId)?.barcode ?? null) as string | null,
  }]);
  return (rivals.get(id) ?? []).map((r) => `${r.supermarket}:${r.price}:${r.rowType}`).sort();
};

const linked = (readings: Row[], offers: Row[] = []): Case => ({
  products: [{ id: 'p1', name: NAME, barcode: null }, { id: 'p2', name: NAME, barcode: null }],
  items: [{ productId: 'p1', supermarket: 'ab', chainItemcode: 'A', itemName: NAME }, { productId: 'p2', supermarket: 'masoutis', chainItemcode: 'M', itemName: NAME }],
  offers: [{ id: uuid(1), productId: 'p1', productName: NAME, supermarket: 'ab', chainItemcode: 'A', discountedPrice: 1 }, ...offers],
  readings: readings.map((r) => ({ productId: 'p2', supermarket: 'masoutis', chainItemcode: 'M', recordedAt: day(3), ...r })),
  verdicts: [verdict({ chain: 'ab', code: 'A' }, { chain: 'masoutis', code: 'M' })],
});

describe('the other stores’ prices of an offer', () => {
  beforeEach(() => { h.db = {}; });

  // The page dropped this price and the lists showed it (2026-12-26).
  it('count a reading without a code beside one under a code the store no longer uses', async () => {
    const c = linked([{ chainItemcode: null, price: 1.5 }, { chainItemcode: 'OLD', price: 1.7, recordedAt: day(5) }]);
    fill(c);
    expect(await onPage(uuid(1))).toEqual(['masoutis:1.5:shelf']);
    expect(await inLists(uuid(1))).toEqual(['masoutis:1.5:shelf']);
    expect(await onCard(c, uuid(1))).toEqual(['masoutis:1.5:shelf']);
  });

  it('come to the page with what it draws: the offer whole, the regular price with its dates', async () => {
    fill(linked([{ price: 1.7 }]));
    expect(await getPriceComparison(uuid(1))).toEqual([expect.objectContaining({
      rowType: 'shelf', id: 'shelf:masoutis', price: 1.7, code: 'M', recordedAt: day(3).toISOString(), checkedAt: day(0).toISOString(),
    })]);
    fill(linked([{ price: 1.7 }], [{ id: uuid(2), productId: 'p2', productName: NAME, supermarket: 'masoutis', chainItemcode: 'M', discountedPrice: 1.2 }]));
    expect(await getPriceComparison(uuid(1))).toEqual([expect.objectContaining({
      rowType: 'offer', id: uuid(2), discountedPrice: 1.2, otherWeight: false, store: {}, updatedAt: day(0).toISOString(),
    })]);
  });

  it('leave out an offer that is over and one only for members', async () => {
    for (const no of [{ validUntil: day(1) }, { isActive: false }, { offerType: 'member' }, { offerType: 'online' }]) {
      fill(linked([], [{ id: uuid(2), productId: 'p2', productName: NAME, supermarket: 'masoutis', chainItemcode: 'M', discountedPrice: 0.5, ...no }]));
      expect(await onPage(uuid(1))).toEqual([]);
      expect(await inLists(uuid(1))).toEqual([]);
    }
  });

  it('are the same on the page, in the lists and on the card, whatever the data', async () => {
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)];
    const names = [NAME, NAME, 'Μακαρόνια Misko Νο6 500γρ', 'Misko Μακαρόνια Νο6 1kg', 'Misko Μακαρόνια Νο10 500g', 'Misko Μακαρόνια Νο6 2x500g'];
    let withRows = 0;
    for (let n = 0; n < 400; n++) {
      const items = CHAINS.flatMap((supermarket) => Array.from({ length: 1 + Math.floor(rnd() * 3) }, (_, k) => (
        { productId: pick(['p1', 'p1', 'p2', 'p3']), supermarket, chainItemcode: `${supermarket}${k}`, itemName: rnd() < 0.9 ? pick(names) : null })));
      const side = (i: (typeof items)[number]) => ({ chain: i.supermarket, code: i.chainItemcode });
      const c: Case = {
        items,
        products: ['p1', 'p2', 'p3'].map((id, i) => ({ id, name: pick(names), barcode: rnd() < 0.6 ? `520${i}` : null })),
        offers: items.filter((_, i) => i === 0 || rnd() < 0.35).map((i, k) => (
          { ...i, id: uuid(k), productName: i.itemName ?? NAME, discountedPrice: 1 + Math.floor(rnd() * 300) / 100, offerType: k > 0 && rnd() < 0.1 ? 'online' : null })),
        readings: items.filter(() => rnd() < 0.8).map((i) => (
          { ...i, chainItemcode: pick([null, null, 'OLD', i.chainItemcode, i.chainItemcode, i.chainItemcode]), price: 1 + Math.floor(rnd() * 900) / 100, recordedAt: day(1 + rnd() * 100), lastSeenAt: day(rnd() < 0.85 ? 0 : 40) })),
        verdicts: items.flatMap((a, i) => items.slice(i + 1).filter((b) => a.supermarket !== b.supermarket && rnd() < 0.55)
          .map((b) => verdict(side(a), side(b), pick(['same', 'same', 'different', 'unsure'])))),
      };
      fill(c);
      const page = await onPage(uuid(0));
      if (page.length > 0) withRows++;
      expect(await inLists(uuid(0)), `lists, case ${n}`).toEqual(page);
      expect(await onCard(c, uuid(0)), `card, case ${n}`).toEqual(page);
    }
    expect(withRows).toBeGreaterThan(100);
  });
});
