import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ default: { $queryRawUnsafe: db.read } }));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

import { byEndAt, byHot, endsSoon, loadLiveOffers, READ_SHARE_MS, type LiveOffer } from './live-offers';
import { printOf, sealOffers } from './offer-file';

describe('live offers', () => {
  it('hottest first, then ending first, then always the same order', () => {
    const o = (id: string, hotScore: number, validUntil: number) => ({ id, hotScore, validUntil });
    expect([o('c', 1, 5), o('b', 1, 5), o('d', 1, 2), o('a', 0, 1), o('e', 9, 9)].sort(byHot).map((x) => x.id)).toEqual(['e', 'd', 'b', 'c', 'a']);
  });

  it('ending soon: the first end first, but groceries before the clothes of the same leaflet', () => {
    const day = (d: number) => Date.parse(`2026-12-0${d}T21:59:59Z`); // the end of that day in Greece
    const o = (id: string, category: string, validUntil: number, hotScore = 1) => ({ id, category, validUntil, hotScore });
    const rows = [o('Φόρεμα πλεκτό', 'Άλλο', day(1), 9), o('Πράσα', 'Φρούτα & Λαχανικά', day(2)), o('Μπούτι', 'Κρέας & Ψάρι', day(2) - 1000, 5), o('Μήλα', 'Φρούτα & Λαχανικά', day(2) - 9000), o('Καφές', 'Πρωινό & Ροφήματα', day(6))];
    expect(rows.sort(byEndAt(Date.parse('2026-12-01T08:00:00Z'))).map((r) => r.id)).toEqual(['Μπούτι', 'Μήλα', 'Πράσα', 'Καφές', 'Φόρεμα πλεκτό']);
  });

  it('ending soon: on a day the shops are closed, what ends tonight comes after the rest', () => {
    const o = (id: string, iso: string) => ({ id, category: 'Τυριά', validUntil: Date.parse(iso), hotScore: 1 });
    const rows = [o('tonight', '2027-01-01T21:59:59Z'), o('tomorrow', '2027-01-02T21:59:59Z'), o('wednesday', '2027-01-06T21:59:59Z')];
    const order = (now: string) => [...rows].sort(byEndAt(Date.parse(now))).map((r) => r.id);
    expect(order('2027-01-01T08:00:00Z')).toEqual(['tomorrow', 'wednesday', 'tonight']);
    expect(order('2026-12-31T08:00:00Z')).toEqual(['tonight', 'tomorrow', 'wednesday']);
  });

  it('ending soon: a date the store did not publish is no deadline', () => {
    const day = 86_400_000;
    expect(endsSoon({ datesFromSource: true, validUntil: 7 * day }, 0)).toBe(true);
    expect(endsSoon({ datesFromSource: false, validUntil: 2 * day }, 0)).toBe(false);
    expect(endsSoon({ datesFromSource: true, validUntil: 8 * day }, 0)).toBe(false);
    expect(endsSoon({ datesFromSource: true, validUntil: 0 }, 0)).toBe(false);
  });

  it('lists built together share one read; a later one does not join an old read', async () => {
    vi.useFakeTimers();
    db.read.mockImplementation(() => new Promise((r) => setTimeout(() => r([]), 10_000)));
    const first = loadLiveOffers();
    expect(loadLiveOffers()).toBe(first);
    vi.advanceTimersByTime(READ_SHARE_MS);
    const second = loadLiveOffers();
    expect(second).not.toBe(first);
    expect(db.read).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10_000);
    void loadLiveOffers(); // nothing is kept once the read has ended
    expect(db.read).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
});

describe('live offers from the files', () => {
  const NOW = Date.parse('2027-01-02T10:00:00Z');
  const offer = (id: string, supermarket: string, price: number, more: Partial<LiveOffer> = {}): LiveOffer => ({
    id, productId: null, supermarket, productName: id, category: 'Τυριά', browseCat: null, browseSub: null, browseLeaf: null, discountedPrice: price,
    originalPrice: null, discountPercent: null, baselinePrice: null, impliedPercent: null, hotScore: 1, comparisonCount: 0, isCheapestInCluster: false,
    datesFromSource: true, validUntil: NOW + 86_400_000, createdAt: 1, description: null, brand: null, ...more,
  });
  /** What the database holds, and what the storage answers for each store. */
  let offers: LiveOffer[]; let prints: Record<string, string>; let storage: Record<string, () => Response | Promise<Response>>;
  let asked: string[];
  const fileOf = (store: string, mark: string, row: LiveOffer, key = 'key') => () => new Response(new Uint8Array(sealOffers(store, [{ ...row, mark }], key)));
  const fromDatabase = () => db.read.mock.calls.filter(([sql]) => !/AS print/.test(sql)).map(([, stores]) => stores);
  const prices = async () => Object.fromEntries((await loadLiveOffers()).map((o) => [o.id, o.discountedPrice]));

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    vi.stubEnv('CRON_SECRET', 'key');
    vi.stubEnv('OFFER_FILES_URL', 'https://files.test');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    offers = [offer('a1', 'ab', 1), offer('l1', 'lidl', 2)];
    prints = { ab: printOf(['5']), lidl: printOf(['6']) };
    storage = { ab: fileOf('ab', '5', offers[0]), lidl: fileOf('lidl', '6', offers[1]) };
    asked = [];
    db.read.mockReset().mockImplementation(async (sql: string, stores?: string[]) => (/AS print/.test(sql)
      ? Object.entries(prints).map(([store, print]) => ({ store, print })) : offers.filter((o) => stores!.includes(o.supermarket!)).map((o) => ({ ...o }))));
    vi.stubGlobal('fetch', async (url: string) => { const store = /v1\/(\w+)\.bin/.exec(url)![1]; asked.push(store); return storage[store](); });
  });
  // The minute without the storage must not reach the next test.
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.resetModules(); });
  const fresh = async () => { vi.resetModules(); const m = await import('./live-offers'); return Object.fromEntries((await m.loadLiveOffers()).map((o) => [o.id, o.discountedPrice])); };

  it('reads no offer from the database while the files hold the same', async () => {
    expect(await prices()).toEqual({ a1: 1, l1: 2 });
    expect(fromDatabase()).toEqual([]);
  });

  it('a price that changed after the file was written is never shown old; only that store is read', async () => {
    offers[0] = offer('a1', 'ab', 0.79);
    prints.ab = '1:999';
    vi.setSystemTime(NOW + 5_000);
    expect(await prices()).toEqual({ a1: 0.79, l1: 2 });
    expect(fromDatabase()).toEqual([['ab']]);
  });

  it('an offer whose last day has passed is not shown, though its file still holds it', async () => {
    storage.ab = fileOf('ab', '5', offer('a1', 'ab', 1, { validUntil: NOW - 1 }));
    expect(await fresh()).toEqual({ l1: 2 });
  });

  it('no file, a file that is not ours, no key: the database answers', async () => {
    storage.ab = () => new Response('', { status: 404 });
    storage.lidl = fileOf('lidl', '6', offer('l1', 'lidl', 0.01), 'somebody else');
    expect(await fresh()).toEqual({ a1: 1, l1: 2 });
    expect(fromDatabase()).toEqual([['ab', 'lidl']]);
    vi.stubEnv('CRON_SECRET', '');
    asked = [];
    expect(await fresh()).toEqual({ a1: 1, l1: 2 });
    expect(asked).toEqual([]);
  });

  it('a storage that is down costs one try, then a minute of rest', async () => {
    storage.ab = storage.lidl = () => Promise.reject(new Error('down'));
    vi.resetModules();
    const m = await import('./live-offers');
    for (const later of [0, 10_000, 70_000]) {
      vi.setSystemTime(NOW + later);
      expect((await m.loadLiveOffers()).map((o) => o.id)).toEqual(['a1', 'l1']);
    }
    expect(asked).toEqual(['ab', 'lidl', 'ab', 'lidl']);
  });

  it('a database that does not answer is an error, never an empty list', async () => {
    db.read.mockRejectedValue(new Error('no connection'));
    await expect(fresh()).rejects.toThrow('no connection');
  });
});
