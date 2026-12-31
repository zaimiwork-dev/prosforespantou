import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// When may a run end offers? The whole pipeline against tables in memory.
type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, refuse: null as null | ((table: string, op: string, data: unknown) => boolean) }));
vi.mock('../../lib/prisma.ts', () => {
  const COLUMNS: Record<string, string[]> = { supermarket_chainItemcode: [], rawName_supermarket: [], supermarket_source_chainItemcode: [] };
  const value = (v: unknown) => (v instanceof Date ? v.getTime() : v);
  const test = (row: Row, where: Row = {}): boolean => Object.entries(where).every(([k, w]) => {
    if (k === 'OR') return (w as Row[]).some((x) => test(row, x));
    if (k in COLUMNS) return test(row, w as Row);
    const have = value(row[k] ?? null);
    if (w === null || typeof w !== 'object' || w instanceof Date) return have === value(w);
    // As in SQL: a comparison with NULL is never true.
    return Object.entries(w).every(([op, x]) => {
      if (op === 'not' && x === null) return have !== null;
      if (have === null) return false;
      if (op === 'in') return (x as unknown[]).includes(have);
      if (op === 'notIn') return !(x as unknown[]).includes(have);
      if (op === 'not') return have !== value(x);
      if (op === 'gt') return (have as number) > (value(x) as number);
      if (op === 'lt') return (have as number) < (value(x) as number);
      throw new Error(`the test tables do not know «${op}»`);
    });
  });
  let ids = 0;
  const table = (name: string) => {
    const rows = () => (db.tables[name] ??= []);
    const guard = (op: string, data: unknown) => { if (db.refuse?.(name, op, data)) throw new Error(`refused: ${name}.${op}`); };
    const stamp = name === 'discount' ? () => ({ updatedAt: new Date() }) : () => ({});
    const create = async ({ data }: { data: Row }) => { guard('create', data); const row = { id: `${name}-${ids++}`, createdAt: new Date(), recordedAt: new Date(), clickCount: 0, ...stamp(), ...data }; rows().push(row); return row; };
    const change = (row: Row, data: Row) => Object.assign(row, stamp(), data);
    type Sort = Record<string, 'asc' | 'desc'>;
    const find = async ({ where, orderBy = [] }: { where?: Row; orderBy?: Sort | Sort[] } = {}) => rows().filter((r) => test(r, where)).sort((a, b) => {
      for (const o of [orderBy].flat()) for (const [k, dir] of Object.entries(o)) {
        const d = Number(value(a[k])) - Number(value(b[k]));
        if (d) return dir === 'asc' ? d : -d;
      }
      return 0;
    }).map((r) => ({ ...r }));
    const first = async (args: { where?: Row }) => (await find(args))[0] ?? null;
    return {
      create, findMany: find, findFirst: first, findUnique: first,
      count: async ({ where }: { where: Row }) => (await find({ where })).length,
      update: async ({ where, data }: { where: Row; data: Row }) => { guard('update', data); return change(rows().find((r) => test(r, where))!, data); },
      updateMany: async ({ where, data }: { where: Row; data: Row }) => { const hit = rows().filter((r) => test(r, where)); hit.forEach((r) => change(r, data)); return { count: hit.length }; },
      upsert: async ({ where, create: data, update }: { where: Row; create: Row; update: Row }) => { guard('upsert', data); const row = rows().find((r) => test(r, where)); return row ? change(row, update) : create({ data }); },
    };
  };
  // The newest price of each code (lib/snapshot-seen).
  const newest = (chain: string, products: string[]) => {
    const rows = (db.tables.priceSnapshot ?? []).filter((r) => r.supermarket === chain && products.includes(r.productId as string)).sort((a, b) => +(b.recordedAt as Date) - +(a.recordedAt as Date));
    return rows.filter((r, i) => rows.findIndex((x) => x.productId === r.productId && x.chainItemcode === r.chainItemcode) === i).map((r) => ({ ...r }));
  };
  // The offers seen unchanged, saved together (lib/unchanged-offers).
  const saved = (ids: string[], products: string[], at: string) => ids.filter((id, i) => { const row = (db.tables.discount ?? []).find((r) => r.id === id && r.productId === products[i] && r.isActive); if (row) row.updatedAt = new Date(at); return row; }).map((id) => ({ id }));
  const raw = async (sql: string, ...args: unknown[]) => (/UPDATE discounts/.test(sql) ? saved(...(args as Parameters<typeof saved>)) : /FROM price_snapshots/.test(sql) ? newest(...(args as Parameters<typeof newest>)) : []);
  return { default: new Proxy({ $disconnect: async () => {}, $queryRawUnsafe: raw } as Record<string, unknown>, { get: (o, k: string) => (o[k] ??= k === 'then' ? undefined : table(k)) }) };
});
// What the run does last, in order: the cards counted again (with what it touched), the site refreshed.
const last = vi.hoisted(() => [] as { step: string; chain?: string; touched?: { code: string | null; productId: string | null }[] }[]);
vi.mock('./comparison-marks.mjs', () => ({ recountAfterImport: async (_db: unknown, chain: string, touched: []) => { last.push({ step: 'count', chain, touched }); } }));
vi.mock('./revalidate-site.mjs', () => ({ revalidateSite: async () => { last.push({ step: 'refresh' }); return true; } }));
import prisma from '../../lib/prisma.ts';
import * as pipeline from './ingest-offers.mjs';

type Report = { deactivated: number; healthOk: boolean; errors: number; warnings: string[]; priceChanges: number };
const ingestOffers = pipeline.ingestOffers as unknown as (run: Row) => Promise<Report>;
const item = (i: number, extra: Row = {}) => ({ chainItemcode: `c${i}`, name: `Προϊόν ${i} 500g`, price: 2, category: 'Τρόφιμα', ...extra });
const items = (n: number, from = 0, extra: Row = {}) => Array.from({ length: n }, (_, i) => item(i + from, extra));
const YESTERDAY = new Date('2026-12-24T03:00:00Z');
const NEXT_MONTH = new Date('2027-01-20T00:00:00Z');
const offer = (code: string | null, extra: Row = {}) => ({ id: `d-${extra.supermarket ?? 'mymarket'}-${extra.source ?? 'web'}-${code}`, supermarket: 'mymarket', source: 'web', chainItemcode: code, productId: null, discountedPrice: 2, isActive: true, storeId: 's', clickCount: 0, createdAt: YESTERDAY, updatedAt: YESTERDAY, validUntil: NEXT_MONTH, ...extra });
const live = (where: Row = {}) => db.tables.discount.filter((d) => d.isActive && Object.entries({ supermarket: 'mymarket', source: 'web', ...where }).every(([k, v]) => d[k] === v)).length;
const run = (extra: Row) => ingestOffers({ chain: 'mymarket', source: 'web', ...extra });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-25T03:00:00Z'), toFake: ['Date'] });
  vi.stubEnv('LIMIT', '');
  vi.stubEnv('RESEND_API_KEY', '');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  db.refuse = null;
  last.length = 0;
  db.tables = {
    store: [{ id: 's', name: 'My Market' }],
    discount: [...items(100).map((i) => offer(i.chainItemcode)), offer('c1', { supermarket: 'ab' }), offer('c1', { source: 'leaflet' })],
  };
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('a run ends only what the store no longer lists', () => {
  it('ends that, and nothing of another store or another list', async () => {
    const r = await run({ items: items(90) });
    expect([r.deactivated, r.healthOk, live()]).toEqual([10, true, 90]);
    expect([live({ supermarket: 'ab' }), live({ source: 'leaflet' })]).toEqual([1, 1]);
  });

  it.each([
    ['nothing was read', { items: [] }],
    ['less than half of what is live was read', { items: items(49) }],
    ['the reader says that it missed a part', { items: items(90), partial: true }],
    ['it missed a part, though it read as many as the store states', { items: items(60), partial: true, siteTotal: 60 }],
  ])('ends nothing when %s', async (_why, args) => {
    const r = await run(args);
    expect([r.deactivated, r.healthOk, live()]).toEqual([0, false, 100]);
    expect(r.warnings).not.toEqual([]);
  });

  it('ends nothing on a try with LIMIT, however many it reads and whatever the reader calls the whole list', async () => {
    vi.stubEnv('LIMIT', '60');
    const r = await run({ items: items(60), siteTotal: 60 });
    expect([r.deactivated, r.healthOk, live()]).toEqual([0, false, 100]);
  });

  it('a dry run writes nothing at all', async () => {
    db.tables = { discount: [] };
    await run({ items: items(5), dryRun: true });
    expect(Object.values(db.tables).flat()).toEqual([]);
  });
});

describe('the comparison on the cards', () => {
  const codes = () => last[0].touched!.map((t) => t.code).sort();

  it('is counted again for what is new, changed or ended, before the site shows the new prices', async () => {
    // The nine of the store that are filed under a product are saved together when nothing changed.
    db.tables.discount = items(10).map((i, n) => offer(i.chainItemcode, { productId: `p${n}` }));
    db.tables.chainProductMapping = items(10).map((i, n) => ({ id: `m${n}`, supermarket: 'mymarket', chainItemcode: i.chainItemcode, productId: `p${n}`, matchedVia: 'barcode' }));
    db.tables.product = items(10).map((i, n) => ({ id: `p${n}`, name: i.name, unitInfo: null, barcode: null }));
    const r = await run({ items: [...items(8), item(8, { price: 1.5 }), item(20)] });
    expect([r.healthOk, r.deactivated, r.warnings]).toEqual([true, 1, []]);
    expect(last.map((x) => x.step)).toEqual(['count', 'refresh']);
    expect(last[0].chain).toBe('mymarket');
    expect(codes()).toEqual(['c20', 'c8', 'c9']); // new, another price, ended
    expect(last[0].touched).toContainEqual({ code: 'c9', productId: 'p9' });
    expect(last[0].touched).toContainEqual({ code: 'c8', productId: 'p8' });
  });

  it('also after a run that missed a part: what it wrote is live', async () => {
    db.tables.discount = [];
    await run({ items: items(3), partial: true });
    expect(codes()).toEqual(['c0', 'c1', 'c2']);
  });

  it('is left alone by a dry run', async () => {
    await run({ items: items(5), dryRun: true });
    expect(last).toEqual([]);
  });
});

describe('an item that could not be saved', () => {
  const refuse = (...names: string[]) => { db.refuse = (_t, _op, data) => names.includes(String((data as Row).productName)); };

  it('keeps its offer, and what the store dropped still ends', async () => {
    db.tables.discount.push(offer(null, { id: 'old', productId: 'p' })); // a row from before the codes
    refuse('Προϊόν 3 500g', 'Προϊόν 4 500g');
    const r = await run({ items: items(90) });
    expect([r.errors, r.deactivated, r.healthOk]).toEqual([2, 11, true]);
    expect(db.tables.discount.find((d) => d.chainItemcode === 'c3')).toMatchObject({ isActive: true, updatedAt: YESTERDAY });
    expect(db.tables.discount.find((d) => d.id === 'old')).toMatchObject({ isActive: false });
    expect(r.warnings.join()).toContain('2 item(s) could not be saved');
  });

  it('without a code, keeps every offer that has none', async () => {
    db.tables.discount.push(offer(null, { id: 'old', productId: 'p' }));
    db.refuse = (table, _op, data) => table === 'pendingMatch' && (data as Row).rawName === 'Χωρίς κωδικό';
    const r = await run({ items: [...items(90), { name: 'Χωρίς κωδικό', price: 1 }] });
    expect([r.errors, r.deactivated]).toEqual([1, 10]);
    expect(db.tables.discount.find((d) => d.id === 'old')).toMatchObject({ isActive: true });
  });

  it('many of them: the run is not healthy and ends nothing', async () => {
    refuse(...items(20).map((i) => i.name));
    const r = await run({ items: items(90) });
    expect([r.errors, r.deactivated, r.healthOk, live()]).toEqual([20, 0, false, 100]);
  });
});

describe('a name the store cut short (Γαλαξίας, lib/readable-name)', () => {
  const cut = { name: 'GO ON PR.CRIP ΜΠΑΡ.PENU&CAR.50ΓΡ', chainItemcode: 'g1', price: 1.2 };
  const record = { id: 'p', name: 'Go On Μπάρα Πρωτεΐνης Peanut & Caramel 50γρ', unitInfo: null };
  const names = async (supermarket: string, matchedVia: string) => {
    db.tables = { product: [record], chainProductMapping: [{ id: 'm', supermarket, chainItemcode: 'g1', productId: 'p', matchedVia }] };
    await run({ chain: supermarket, items: [cut] });
    const first = db.tables.discount.map((d) => d.productName);
    await run({ chain: supermarket, items: [cut] }); // the second night: nothing changed
    return [...first, ...db.tables.discount.map((d) => d.productName)];
  };

  it('is shown in full when the barcode says which product it is', async () => {
    expect(await names('galaxias', 'barcode')).toEqual([record.name, record.name]);
  });
  it('stays as the store wrote it when only its name was matched, or at another store', async () => {
    expect(await names('galaxias', 'cache')).toEqual([cut.name, cut.name]);
    expect(await names('bazaar', 'barcode')).toEqual([cut.name, cut.name]);
  });
});

describe('the questions for 100 items asked together (lib/read-ahead)', () => {
  const linked = (code: string, productId: string) => ({ id: `m-${code}`, supermarket: 'mymarket', chainItemcode: code, productId, matchedVia: 'barcode' });
  const offers = () => db.tables.discount.map((d) => [d.chainItemcode, d.productId, d.discountedPrice]);

  it('two codes of one product, both new: the first gets it, the second goes to the review list', async () => {
    db.tables = { product: [{ id: 'p', name: 'Προϊόν 1 500g' }], chainProductMapping: [linked('c1', 'p'), linked('c2', 'p')] };
    await run({ items: [item(1), item(2, { price: 3 })] });
    expect(offers()).toEqual([['c1', 'p', 2], ['c2', null, 3]]);
    expect(db.tables.pendingMatch.map((q) => q.rawName)).toEqual(['Προϊόν 2 500g']);
  });

  it('one code listed twice: one offer, one price', async () => {
    db.tables = { product: [{ id: 'p', name: 'Προϊόν 1 500g' }], chainProductMapping: [linked('c1', 'p')] };
    await run({ items: [item(1), item(1)] });
    expect(offers()).toEqual([['c1', 'p', 2]]);
    expect(db.tables.priceSnapshot).toHaveLength(1);
  });

  it('the review list is written when something about the item changed, not every night', async () => {
    db.tables = { pendingMatch: [{ id: 'q', supermarket: 'mymarket', rawName: 'Προϊόν 1 500g', rawPrice: 2, brand: null, imageUrl: null }] };
    const wrote = vi.spyOn((prisma as unknown as Record<string, { upsert: () => unknown }>).pendingMatch, 'upsert');
    await run({ items: [item(1)] });
    expect(wrote).not.toHaveBeenCalled();
    await run({ items: [item(1, { price: 1.5 })] });
    expect(db.tables.pendingMatch).toMatchObject([{ id: 'q', rawPrice: 1.5 }]);
  });

  it('asks as often for 90 changed offers as for 9', async () => {
    const tables = prisma as unknown as Record<string, Record<string, () => unknown>>;
    const asked = async (n: number) => {
      const list = items(n, n * 1000, { price: 1.5 }); // products of its own: their names are kept from run to run
      db.tables = { product: list.map((i) => ({ id: i.chainItemcode, name: i.name })), chainProductMapping: list.map((i) => linked(i.chainItemcode, i.chainItemcode)), discount: list.map((i) => offer(i.chainItemcode, { productId: i.chainItemcode })) };
      const spies = ['discount', 'chainProductMapping', 'matchCache', 'pendingMatch', 'product', 'priceSnapshot'].flatMap((t) => ['findMany', 'findFirst', 'findUnique'].map((op) => vi.spyOn(tables[t], op))).concat(vi.spyOn(prisma as unknown as Record<string, () => unknown>, '$queryRawUnsafe'));
      const r = await run({ items: list });
      const calls = spies.reduce((sum, spy) => sum + spy.mock.calls.length, 0);
      spies.forEach((spy) => spy.mockRestore());
      expect([r.errors, r.priceChanges]).toEqual([0, n]);
      return calls;
    };
    expect(await asked(90)).toBe(await asked(9));
  });
});

describe('an old price without a name (lib/price-timeline PRICE_SEEN) stays on its own day', () => {
  const AUGUST = new Date('2026-08-16T04:00:00Z');
  const seen = { id: 's', productId: 'p', supermarket: 'mymarket', chainItemcode: 'c1', price: 2, kind: 'seen', recordedAt: AUGUST, lastSeenAt: AUGUST };
  const tables = (discount: Row[]) => ({ product: [{ id: 'p', name: 'Προϊόν 1 500g' }], chainProductMapping: [{ id: 'm', supermarket: 'mymarket', chainItemcode: 'c1', productId: 'p', matchedVia: 'barcode' }], discount, priceSnapshot: [{ ...seen }] });

  it('a new offer at the same price is a reading of its own', async () => {
    db.tables = tables([]);
    await run({ items: [item(1)] });
    expect(db.tables.priceSnapshot).toHaveLength(2);
    expect(db.tables.priceSnapshot[0]).toEqual(seen);
    expect(db.tables.priceSnapshot[1]).toMatchObject({ kind: 'mono', price: 2, chainItemcode: 'c1' });
  });

  it('an offer still running at that price does not extend it', async () => {
    db.tables = tables([offer('c1', { productId: 'p' })]);
    await run({ items: [item(1)] });
    expect(db.tables.priceSnapshot).toEqual([seen]);
  });
});
