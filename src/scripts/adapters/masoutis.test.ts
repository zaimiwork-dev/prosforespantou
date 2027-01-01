import { afterEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => { process.env.PACE_MS = '0'; process.env.JITTER_MS = '0'; });
const ended = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock('../../lib/prisma.ts', () => ({ default: { $executeRaw: async (sql: TemplateStringsArray) => { ended.calls.push(sql.join('?')); return 3083; } } }));
vi.mock('../lib/revalidate-site.mjs', () => ({ revalidateSite: async () => {} }));
vi.mock('../lib/polite-http.mjs', async (real) => ({ ...(await real<object>()), pace: async () => {} }));
const { buyMoreSticker, collectMasoutisOffers, leafletIsOver, runMasoutisAdapter, soldByWeight, toOfferItem } = await import('./masoutis.mjs');

// Fields of real rows (2026-12-22).
const row = (r: Record<string, unknown>) => ({ Itemcode: 1, Discount: 'μόνo', IfWeight: false, ...r });
const POTATOES = row({ ItemDescr: 'Πατάτες Νευροκοπίου 3kg', PosPrice: 1.05, StartPrice: 1.05, ItemVolume: '1.05€/κιλ', IfWeight: true });

describe('Μασούτης: sold by weight', () => {
  it('needs both statements of the store: by weight, and the kilo price is the price', () => {
    expect(soldByWeight(POTATOES)).toBe(true);
    expect(soldByWeight({ ...POTATOES, IfWeight: false })).toBe(false);
    expect(soldByWeight({ ...POTATOES, PosPrice: 3.15 })).toBe(false);
    expect(soldByWeight(row({ PosPrice: 0.96, ItemVolume: '32.00€/κιλ' }))).toBe(false);
    expect(soldByWeight(row({ PosPrice: 0.96, ItemVolume: null, IfWeight: true }))).toBe(false);
  });
});

describe('Μασούτης: what the shopper must buy', () => {
  it('in the few words of a sticker', () => {
    expect(buyMoreSticker('ΜΕ 2Τ ΕΠΙΛ P&G MIX,ΕΚΠ-10% (επιλέξτε 2)')).toBe('-10% στα 2');
    expect(buyMoreSticker('ΜΕ 2Τ DETTOL-VANISΗ MIX,ΕΚΠ-10% (επιλέξτε 2)')).toBe('-10% στα 2');
    expect(buyMoreSticker('1+1 ΔΩΡΟ ΟΜΟΙΑ (επιλέξτε 2)')).toBe('1+1 Δώρο');
    expect(buyMoreSticker('1+1 ΔΩΡΟ (ΟΜΟΙΑ ΕΙΔΗ) (επιλέξτε 2)')).toBe('1+1 Δώρο');
    expect(buyMoreSticker('2+1 ΔΩΡΟ (ΟΜΟΙΑ) (επιλέξτε 3)')).toBe('2+1 Δώρο');
    for (const plain of ['μόνo', '-35%', '', null, undefined]) expect(buyMoreSticker(plain)).toBeNull();
  });
  it('the offer carries it, with «Το κιλό» when both are true', () => {
    expect(toOfferItem(POTATOES)).toMatchObject({ price: 1.05, originalPrice: null, description: 'Το κιλό', offerType: 'mono' });
    expect(toOfferItem(row({ ItemDescr: 'Green 1,5lt', PosPrice: 1.64, StartPrice: 1.64, Discount: '1+1 ΔΩΡΟ ΟΜΟΙΑ (επιλέξτε 2)' })).description).toBe('1+1 Δώρο');
    expect(toOfferItem({ ...POTATOES, Discount: '1+1 ΔΩΡΟ ΟΜΟΙΑ (επιλέξτε 2)' }).description).toBe('1+1 Δώρο · Το κιλό');
    expect(toOfferItem(row({ ItemDescr: 'Κρασί 750ml', PosPrice: 2.82, StartPrice: 4.34, Discount: '-35%' }))).toMatchObject({ originalPrice: 4.34, description: null, offerType: 'strikethrough' });
  });
  it('points too, when nothing else must be done for them', () => {
    expect(toOfferItem(row({ ItemDescr: 'Τυρί 200gr', PosPrice: 3.1, StartPrice: 3.1, Point: '+50 ΄πόντοι' })).description).toBe('+50 πόντοι');
    expect(toOfferItem(row({ ItemDescr: 'Τυρί 200gr', PosPrice: 3.1, StartPrice: 3.1, Point: '+50 ΄πόντοι', Discount: '1+1 ΔΩΡΟ ΟΜΟΙΑ (επιλέξτε 2)' })).description).toBe('1+1 Δώρο');
    expect(toOfferItem(row({ ItemDescr: 'Τυρί 200gr', PosPrice: 3.1, StartPrice: 3.1, Point: '' })).description).toBeNull();
  });
});

describe('Μασούτης: the lists of the shop', () => {
  const NACHOS = { Itemcode: 900, ItemDescr: 'Nachos 225gr', PosPrice: 2.2, StartPrice: 2.2, Discount: '2+1 ΔΩΡΟ (ΟΜΟΙΑ) (επιλέξτε 3)' };
  const rows = (n: number, total: unknown, from = 1) => Array.from({ length: n }, (_, i) => row({ Itemcode: from + i, ItemDescr: `Είδος ${from + i}`, PosPrice: 1, StartPrice: 1, PassKey: total }));
  // What the shop answers: { '<list>': [page 1, page 2, …] }.
  const shop = (lists: Record<string, unknown[]>, leaflets: unknown = []) => vi.stubGlobal('fetch', async (url: string, init?: { body?: string }) => {
    if (String(url).endsWith('/GetCred')) return Response.json({ Uid: 'u', Usl: 's', Key: 'k' });
    if (String(url).endsWith('/GetAllPromoWithImages')) return Response.json(leaflets);
    const { Itemcode, IfWeight } = JSON.parse(init?.body ?? '{}');
    return Response.json(lists[Itemcode]?.[Number(IfWeight) - 1] ?? null);
  });
  const read = (source: string, limit = Infinity) => collectMasoutisOffers({ source, limit, log: () => {} });
  afterEach(() => vi.unstubAllGlobals());

  it('the week and the combinations are one reading, and an item of both keeps what to do for it', async () => {
    shop({ '0,1': [rows(50, 60), rows(10, 60, 51)], '0,3': [[{ ...NACHOS, PassKey: 2 }, { ...NACHOS, Itemcode: 7, ItemDescr: 'Είδος 7' }]] });
    const { items, partial, reportedTotal } = await read('web');
    expect([items.length, partial, reportedTotal]).toEqual([61, false, 61]);
    expect(items.filter((it) => it?.description).map((it) => [it?.chainItemcode, it?.description])).toEqual([['7', '2+1 Δώρο'], ['900', '2+1 Δώρο']]);
  });
  it('a week without combinations is whole', async () => {
    shop({ '0,1': [rows(20, 20)] });
    expect(await read('web')).toMatchObject({ partial: false, reportedTotal: 20 });
  });
  it('a list that ends before the size it states ends no offers', async () => {
    shop({ '0,1': [rows(50, 120), rows(10, 120, 51)], '0,3': [[{ ...NACHOS, PassKey: 1 }]] });
    expect(await read('web')).toMatchObject({ partial: true, reportedTotal: null });
    shop({ '0,1': [rows(20, 20)], '0,3': [[{ ...NACHOS, PassKey: 80 }]] });
    expect(await read('web')).toMatchObject({ partial: true, reportedTotal: null });
  });
  it('a list that states no size is read to its end, and proves nothing about a shrunken shop', async () => {
    shop({ '0,2': [rows(50, undefined), rows(3, undefined, 51)] });
    expect(await read('leaflet')).toMatchObject({ partial: false, reportedTotal: null, items: { length: 53 } });
  });
  it('an empty week or leaflet is a failure, and so is an answer that is no list', async () => {
    shop({ '0,3': [[{ ...NACHOS, PassKey: 1 }]] });
    await expect(read('web')).rejects.toThrow('list 0,1 is empty');
    await expect(read('leaflet')).rejects.toThrow('list 0,2 is empty');
    shop({ '0,1': [{ Message: 'error' }] });
    await expect(read('web')).rejects.toThrow('no list but');
  });
  // 1 January 2027: the leaflet ended at midnight, and 3,083 of its prices stayed in the app.
  it('a leaflet that is over takes its offers with it; a shop that does not answer takes none', async () => {
    const run = (over = {}) => runMasoutisAdapter({ source: 'leaflet', log: () => {}, ...over });
    const WINE = [{ PromoID: '412', Descr: 'Χριστουγεννιάτικη Κάβα 2026', ToDate: '06/01/2027', PromoType: 'Φυλλάδιο' }];
    shop({ '0,1': [rows(50, 460)] }, WINE);
    expect(await leafletIsOver({}, { log: () => {} })).toBe(true);
    await expect(run({ dryRun: true })).rejects.toThrow('list 0,2 is empty');
    await expect(run({ limit: 5 })).rejects.toThrow('list 0,2 is empty');
    expect(ended.calls).toEqual([]);
    await expect(run()).rejects.toThrow('the leaflet is over (3083 offers ended)');
    expect(ended.calls).toEqual([expect.stringContaining("source = 'leaflet' AND is_active")]);
    // Nothing of the week, no leaflets named, or the list is back a minute later: not over.
    shop({}, WINE);
    await expect(run()).rejects.toThrow('list 0,2 is empty');
    shop({ '0,1': [rows(50, 460)] }, []);
    await expect(run()).rejects.toThrow('list 0,2 is empty');
    shop({ '0,1': [rows(50, 460)], '0,2': [rows(50, 3000)] }, WINE);
    expect(await leafletIsOver({}, { log: () => {} })).toBe(false);
    expect(ended.calls).toHaveLength(1);
  });
  it('a run with a limit never ends offers', async () => {
    shop({ '0,1': [rows(50, 60), rows(10, 60, 51)] });
    expect(await read('web', 5)).toMatchObject({ partial: true, reportedTotal: null, items: { length: 5 } });
  });
});
