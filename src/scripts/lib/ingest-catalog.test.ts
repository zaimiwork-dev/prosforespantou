import { beforeEach, describe, expect, it, vi } from 'vitest';

// The one writer that creates products, against tables in memory.
type Mapping = { supermarket: string; chainItemcode: string; productId: string; matchedVia: string | null; itemName?: string | null };
const db = vi.hoisted(() => ({
  mappings: [] as Mapping[],
  products: [] as { id: string; name: string; barcode: string | null; unitInfo: string | null; browseCat?: string | null; photo?: string }[],
  moved: [] as { table: string; args: unknown[] }[],
  snapshots: [] as { productId: string; chainItemcode: string | null; price: number }[],
  offers: [] as { productId: string; chainItemcode: string; discountedPrice: number; offerType: string; description: string | null }[],
}));
vi.mock('../../lib/prisma.ts', () => {
  const one = (w: { supermarket_chainItemcode: { supermarket: string; chainItemcode: string } }) => db.mappings.find((m) => m.supermarket === w.supermarket_chainItemcode.supermarket && m.chainItemcode === w.supermarket_chainItemcode.chainItemcode);
  return { default: {
    ingestRun: { findMany: async () => [], create: async () => ({}) },
    store: { upsert: async () => ({ id: 'store' }) },
    chainProductMapping: {
      findMany: async ({ where }: { where: { supermarket: string } }) => db.mappings.filter((m) => m.supermarket === where.supermarket).map((m) => ({ ...m })),
      update: async ({ where, data }: { where: Parameters<typeof one>[0]; data: Partial<Mapping> }) => Object.assign(one(where)!, data),
      upsert: async ({ where, create, update }: { where: Parameters<typeof one>[0]; create: Mapping; update: Partial<Mapping> }) => { const m = one(where); if (m) Object.assign(m, update); else db.mappings.push(create); },
      updateMany: async () => ({ count: 0 }),
    },
    product: {
      findMany: async ({ where }: { where: { id: { in: string[] } } }) => db.products.filter((p) => where.id.in.includes(p.id)),
      create: async ({ data }: { data: { name: string; barcode: string | null; unitInfo: string | null; browseCat: string | null } }) => { const p = { id: `new-${db.products.length}`, name: data.name, barcode: data.barcode, unitInfo: data.unitInfo, browseCat: data.browseCat }; db.products.push(p); return p; },
      updateMany: async () => ({ count: 0 }),
    },
    comparisonVerdict: { findMany: async () => [] },
    discount: { findMany: async () => db.offers },
    priceSnapshot: { findMany: async () => [], createMany: async ({ data }: { data: typeof db.snapshots }) => { db.snapshots.push(...data); }, updateMany: async () => ({ count: 0 }) },
    $queryRawUnsafe: async (sql: string, ids: string[]) => (/AS photo/.test(sql) ? db.products.filter((p) => ids.includes(p.id) && !p.photo).map((p) => ({ id: p.id, name: p.name, unitInfo: p.unitInfo, photo: '' }))
      : /FROM products/.test(sql) ? db.products.filter((p) => ids.includes(p.id)).map((p) => ({ id: p.id, name: p.name, unitInfo: p.unitInfo, barcodes: p.barcode ? [p.barcode] : [] })) : []),
    $executeRawUnsafe: async (sql: string, ...args: unknown[]) => { db.moved.push({ table: /UPDATE (\w+)/.exec(sql)![1], args }); return 1; },
    $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops),
  } };
});
// What the run does last, in order: the cards counted again (with what it touched), the site refreshed.
const last = vi.hoisted(() => [] as { step: string; chain?: string; touched?: { code: string | null; productId: string | null }[] }[]);
vi.mock('./comparison-marks.mjs', () => ({ recountAfterImport: async (_db: unknown, chain: string, touched: []) => { last.push({ step: 'count', chain, touched }); } }));
vi.mock('./revalidate-site.mjs', () => ({ revalidateSite: async () => { last.push({ step: 'refresh' }); return true; } }));
vi.mock('./item-barcodes.mjs', () => ({ recordItemBarcodes: async () => ({ rows: 0 }), recordItemNames: async () => ({ updated: 0 }) }));
vi.mock('./aisle-memory.mjs', () => ({ checkAisles: async () => [] }));
vi.mock('../../lib/barcode-products.ts', () => ({ productIdsByBarcode: async (_: unknown, codes: string[]) => db.products.filter((p) => p.barcode && codes.includes(p.barcode)).map((p) => [p.barcode, p.id]) }));
import * as pipeline from './ingest-catalog.mjs';

const ingestCatalog = pipeline.ingestCatalog as unknown as (run: Record<string, unknown>) => Promise<Record<string, unknown>>;

const LEGUMES = { id: 'legumes', name: 'KNORR Ζωμός Λαχανικών 12 Κύβοι 120g', barcode: '8714100123454', unitInfo: null };
// Enough items that belong where they are: one that leaves is not «too many at once».
const settled = Array.from({ length: 30 }, (_, i) => ({ chainItemcode: `s${i}`, name: `Προϊόν ${i}`, price: 1 }));
const chicken = { chainItemcode: '7', name: 'Knorr Ζωμός Κότας 12 Κύβοι 120gr', price: 2.5, aisle: 'Παντοπωλείο > Ζωμοί' };

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  db.products = [{ ...LEGUMES }, ...settled.map((s) => ({ id: `p-${s.chainItemcode}`, name: s.name, barcode: null, unitInfo: null }))];
  db.mappings = [
    { supermarket: 'mymarket', chainItemcode: '7', productId: 'legumes', matchedVia: 'cache' },
    ...settled.map((s) => ({ supermarket: 'mymarket', chainItemcode: s.chainItemcode, productId: `p-${s.chainItemcode}`, matchedVia: 'catalog' })),
  ];
  db.moved = [];
  db.snapshots = [];
  db.offers = [];
  last.length = 0;
});
const mappingOf = (code: string) => db.mappings.find((m) => m.chainItemcode === code)!;

describe('ingestCatalog: an item an old name guess filed under another product', () => {
  it('gets its own from the store\'s data, and its history follows', async () => {
    const out = await ingestCatalog({ chain: 'mymarket', items: [...settled, chicken] });
    const own = db.products.at(-1)!;
    expect(own).toMatchObject({ name: chicken.name, browseCat: expect.any(String) }); // it stands on a shelf at once
    expect(mappingOf('7')).toMatchObject({ productId: own.id, matchedVia: 'catalog' });
    expect(out).toMatchObject({ created: 1, rehomed: 1, errors: 0, warnings: [] });
    expect(db.moved.map((m) => m.table)).toEqual(['price_snapshots', 'discounts', 'product_watches', 'match_cache']);
    expect(db.moved[0].args).toEqual(['mymarket', ['7'], ['legumes'], [own.id]]);
    expect(db.snapshots.find((s) => s.chainItemcode === '7')).toMatchObject({ productId: own.id, price: 2.5 });
    // The next night it belongs there.
    expect(await ingestCatalog({ chain: 'mymarket', items: [...settled, chicken] })).toMatchObject({ created: 0, rehomed: 0 });
  });

  it('goes to the product its own barcode names, when one is there', async () => {
    db.products.push({ id: 'chicken', name: 'Knorr Ζωμός Κότας 120g', barcode: '8714100999998', unitInfo: null });
    await ingestCatalog({ chain: 'mymarket', items: [...settled, { ...chicken, barcode: '8714100999998' }] });
    expect(mappingOf('7')).toMatchObject({ productId: 'chicken', matchedVia: 'barcode' });
    expect(db.moved[0].args).toEqual(['mymarket', ['7'], ['legumes'], ['chicken']]);
  });

  it('many at once means the names were read wrong: nobody leaves', async () => {
    const out = await ingestCatalog({ chain: 'mymarket', items: [...settled.slice(0, 3), chicken] });
    expect(mappingOf('7')).toMatchObject({ productId: 'legumes', matchedVia: 'cache' });
    expect(out.warnings).toEqual([expect.stringContaining('too many at once')]);
    expect(db.moved).toEqual([]);
  });

  it('a dry run writes nothing', async () => {
    await ingestCatalog({ chain: 'mymarket', items: [...settled, chicken], dryRun: true });
    expect(mappingOf('7').productId).toBe('legumes');
    expect(db.products).toHaveLength(31);
  });
});

describe('ingestCatalog: the photo of a product it already has', () => {
  const photo = (code: string) => ({ ...settled.find((s) => s.chainItemcode === code)!, imageUrl: `https://cdn.mymarket.gr/${code}.jpg` });
  const saved = () => db.moved.filter((m) => m.table === 'products').map((m) => m.args);

  it('comes from the store\'s list when there is none, never from another item', async () => {
    db.products.find((p) => p.id === 'p-s1')!.photo = 'https://images.prosforespantou.gr/mymarket/a.jpg';
    const out = await ingestCatalog({ chain: 'mymarket', items: [...settled.slice(2), photo('s0'), photo('s1'), { ...chicken, name: 'Knorr Ζωμός 12 Κύβοι 120gr', imageUrl: 'https://cdn.mymarket.gr/7.jpg' }] });
    expect(saved()).toEqual([[['p-s0'], [''], ['https://cdn.mymarket.gr/s0.jpg']]]);
    expect(out).toMatchObject({ photos: 1, warnings: [] });
  });

  it('is left to the store\'s own list: a leaflet gives none, a dry run only says so', async () => {
    await ingestCatalog({ chain: 'mymarket', items: [photo('s0')], sourceLabel: 'leaflet-items' });
    const dry = await ingestCatalog({ chain: 'mymarket', items: [photo('s0')], dryRun: true });
    expect(saved()).toEqual([]);
    expect(dry.photoPlan).toEqual([{ id: 'p-s0', was: '', url: 'https://cdn.mymarket.gr/s0.jpg' }]);
  });

  it('a barcode list that is not the store\'s (Wolt) fills a gap too', async () => {
    db.products.push({ id: 'chicken', name: 'Knorr Ζωμός Κότας 120g', barcode: '8714100999998', unitInfo: null });
    await ingestCatalog({ chain: 'mymarket', sourceLabel: 'wolt', writeMappings: false, requireBarcode: true, items: [{ ...chicken, barcode: '8714100999998', imageUrl: 'https://imageproxy.wolt.com/a' }] });
    expect(saved()).toEqual([[['chicken'], [''], ['https://imageproxy.wolt.com/a']]]);
  });
});

describe('ingestCatalog: the store\'s own barcode corrects a mapping', () => {
  it('and what belongs to the item goes with it', async () => {
    db.products.push({ id: 'chicken', name: 'Knorr Ζωμός Κότας 120g', barcode: '8714100999998', unitInfo: null });
    mappingOf('7').matchedVia = 'catalog';
    const out = await ingestCatalog({ chain: 'mymarket', items: [...settled, { ...chicken, barcode: '8714100999998' }] });
    expect(out).toMatchObject({ rebound: 1, rehomed: 1 });
    expect(mappingOf('7')).toMatchObject({ productId: 'chicken', matchedVia: 'barcode' });
    expect(db.moved[1]).toEqual({ table: 'discounts', args: ['mymarket', ['7'], ['legumes'], ['chicken']] });
  });
});

describe('ingestCatalog: the comparison on the cards', () => {
  it('is counted again for every new regular price and every item that changed product, then the site is refreshed', async () => {
    await ingestCatalog({ chain: 'mymarket', items: [...settled, chicken] });
    const own = db.products.at(-1)!.id;
    expect(last.map((x) => x.step)).toEqual(['count', 'refresh']);
    expect(last[0].touched).toContainEqual({ code: '7', productId: own });
    expect(last[0].touched).toContainEqual({ code: '7', productId: 'legumes' }); // it left this one
    expect(last[0].touched).toContainEqual({ code: 's0', productId: 'p-s0' });
    last.length = 0;
    await ingestCatalog({ chain: 'mymarket', items: settled, dryRun: true });
    expect(last).toEqual([]);
  });
});

describe('ingestCatalog: an item on offer', () => {
  it('the price of its live offer is not stored as its regular price', async () => {
    db.offers = [{ productId: 'p-s0', chainItemcode: 's0', discountedPrice: 1, offerType: 'mono', description: null }, { productId: 'p-s1', chainItemcode: 's1', discountedPrice: 1, offerType: 'mono', description: '1+1 Δώρο' }];
    await ingestCatalog({ chain: 'mymarket', items: settled });
    expect(db.snapshots.map((s) => s.chainItemcode)).toEqual(settled.slice(1).map((s) => s.chainItemcode)); // s1: one piece of a «1+1» costs what it always does
  });
});
