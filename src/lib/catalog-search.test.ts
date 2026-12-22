import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sealIndex, type IndexRow } from './search-index-file';

const db = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ default: { $queryRawUnsafe: db.read } }));
vi.mock('@/actions/get-suggest-index', () => ({ getSuggestIndex: vi.fn() }));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));
vi.mock('next/server', () => ({ after: () => {} }));

const HOUR = 3_600_000;
const product = (name: string): IndexRow => ({ id: '00000001-aaaa-4bbb-8ccc-000000000001', name, brand: '', updated: 1, img: true, sm: null, chains: [], barcode: '' });
const fetched = vi.fn();
let file: { name: string; at: number; etag: string } | null;
let catalogIndex: typeof import('./catalog-search').catalogIndex;
/** What a search on this server sees; a second look, because an old list answers while the new one loads. */
const names = async () => { await catalogIndex({ wait: true }); await vi.advanceTimersByTimeAsync(1); return (await catalogIndex({ wait: true }))?.map((r) => r.name); };

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date('2026-12-22T10:00:00Z') });
  vi.stubEnv('CRON_SECRET', 'secret');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  file = { name: 'from the file', at: Date.now(), etag: '"1"' };
  fetched.mockReset().mockImplementation(async (_url: string, init: { headers: Record<string, string> }) => {
    if (!file) return new Response('', { status: 404 });
    if (init.headers['If-None-Match'] === file.etag) return new Response(null, { status: 304 });
    return new Response(new Uint8Array(sealIndex([product(file.name)], 'secret', file.at)), { headers: { etag: file.etag } });
  });
  vi.stubGlobal('fetch', fetched);
  db.read.mockReset().mockImplementation(async () => [{ id: 'x', name: 'from the database', brand: '', updated_at: new Date(1), img: true, supermarket: null, barcode: null, chains: null }]);
  vi.resetModules();
  ({ catalogIndex } = await import('./catalog-search'));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('catalogIndex: the names a search looks through', () => {
  it('come from the file, without the database; searches arriving together load it once', async () => {
    const all = await Promise.all([catalogIndex({ wait: true }), catalogIndex({ wait: true })]);
    expect(all.map((l) => l![0].name)).toEqual(['from the file', 'from the file']);
    expect(await catalogIndex()).toBe(all[0]);
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(db.read).not.toHaveBeenCalled();
  });

  it('ask for a newer file every hour', async () => {
    await names();
    vi.advanceTimersByTime(HOUR);
    expect(await names()).toEqual(['from the file']); // 304: the same one
    file = { name: 'the next file', at: Date.now(), etag: '"2"' };
    vi.advanceTimersByTime(HOUR);
    expect(await names()).toEqual(['the next file']);
    expect(fetched).toHaveBeenCalledTimes(3);
    expect(db.read).not.toHaveBeenCalled();
  });

  it('come from the database when there is no file, or only an old one', async () => {
    file = null;
    expect(await names()).toEqual(['from the database']);
    vi.advanceTimersByTime(5 * HOUR);
    await names();
    expect(db.read).toHaveBeenCalledTimes(1); // not every hour
    file = { name: 'from the file', at: Date.now(), etag: '"1"' };
    vi.advanceTimersByTime(HOUR);
    expect(await names()).toEqual(['from the file']); // and back

    file.at -= 49 * HOUR;
    vi.resetModules();
    ({ catalogIndex } = await import('./catalog-search'));
    expect(await names()).toEqual(['from the database']);
  });

  it('a failed download keeps the list we have, until it is two days old', async () => {
    await names();
    file = null;
    vi.advanceTimersByTime(HOUR);
    expect(await names()).toEqual(['from the file']);
    expect(db.read).not.toHaveBeenCalled();
    vi.advanceTimersByTime(48 * HOUR);
    expect(await names()).toEqual(['from the database']);
  });

  it('null when nothing can be read: the search then asks the database itself', async () => {
    file = null;
    db.read.mockRejectedValue(new Error('no connection'));
    expect(await catalogIndex({ wait: true })).toBeNull();
  });
});
