// A saved price may be on screen only while it is today's, or with its date
// above it (error + entry = the «τελευταία ενημέρωση …» banner).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CACHE_PREFIX } from './own-storage';
import { DEFAULT_TTL_MS, LATE_MS, MAX_ENTRIES, fetchKey, getState, hydrate, keepFresh, refreshOld, resetCacheForTests, subscribe } from './cache';

const disk = vi.hoisted(() => ({ rows: new Map<string, string>(), full: false }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => disk.rows.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      if (disk.full) throw new Error('database or disk is full');
      disk.rows.set(k, v);
    },
    getAllKeys: async () => [...disk.rows.keys()],
    multiGet: async (keys: string[]) => keys.map((k) => [k, disk.rows.get(k) ?? null]),
    multiRemove: async (keys: string[]) => {
      keys.forEach((k) => disk.rows.delete(k));
      disk.full = false;
    },
  },
}));

const NOW = new Date(2026, 11, 25, 8, 0).getTime();
const YESTERDAY = new Date(2026, 11, 24, 22, 0).getTime();
const save = (key: string, fetchedAt: number) => disk.rows.set(CACHE_PREFIX + key, JSON.stringify({ data: { price: 1 }, fetchedAt }));
const never = () => new Promise(() => {});
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  disk.rows.clear();
  disk.full = false;
  return () => {
    resetCacheForTests();
    vi.useRealTimers();
  };
});

describe('a copy from an earlier day', () => {
  it('waits for the answer, and is never shown when it comes in time', async () => {
    save('feed', YESTERDAY);
    await hydrate('feed');
    fetchKey('feed', async () => ({ price: 2 }));
    expect(getState('feed').entry).toBeUndefined();
    await tick();
    expect(getState('feed')).toMatchObject({ entry: { data: { price: 2 } }, error: false });
  });

  it('is shown with its date at once when there is no signal', async () => {
    save('feed', YESTERDAY);
    await hydrate('feed');
    fetchKey('feed', () => Promise.reject(new TypeError('Network request failed')));
    await tick();
    expect(getState('feed')).toMatchObject({ entry: { fetchedAt: YESTERDAY }, error: true });
  });

  it('is shown with its date when the answer is late, and gives way to it', async () => {
    save('feed', YESTERDAY);
    await hydrate('feed');
    let come = (_: unknown) => {};
    fetchKey('feed', () => new Promise((r) => { come = r; }));
    await tick(LATE_MS);
    expect(getState('feed')).toMatchObject({ entry: { fetchedAt: YESTERDAY }, error: true, fetching: true });
    come({ price: 2 });
    await tick();
    expect(getState('feed')).toMatchObject({ entry: { data: { price: 2 } }, error: false });
  });

  it('under the fallback key follows the same rule', async () => {
    save('feed:last', YESTERDAY);
    await hydrate('feed:last');
    expect(getState('feed:last').entry).toBeUndefined();
    fetchKey('feed:ab', never, { copyTo: 'feed:last' });
    await tick(LATE_MS);
    expect(getState('feed:last').entry?.fetchedAt).toBe(YESTERDAY);
    expect(getState('feed:ab').error).toBe(true);
  });

  it('is shown at once when it holds no prices (store names)', async () => {
    save('meta', YESTERDAY);
    await hydrate('meta', true);
    expect(getState('meta').entry?.fetchedAt).toBe(YESTERDAY);
  });
});

it('today’s copy is shown at once and a slow answer does not flag it', async () => {
  save('feed', NOW - 3_600_000);
  await hydrate('feed');
  expect(getState('feed').entry?.fetchedAt).toBe(NOW - 3_600_000);
  fetchKey('feed', never);
  await tick(LATE_MS);
  expect(getState('feed').error).toBe(false);
});

describe('back from the background', () => {
  it('reloads what a screen shows once it is old, and only then', async () => {
    const fetcher = vi.fn(async () => ({ price: 1 }));
    const load = () => void fetchKey('feed', fetcher);
    load();
    await tick();
    const stop = keepFresh('feed', DEFAULT_TTL_MS, load);
    refreshOld();
    expect(fetcher).toHaveBeenCalledTimes(1);
    await tick(DEFAULT_TTL_MS);
    refreshOld();
    expect(fetcher).toHaveBeenCalledTimes(2);
    await tick(DEFAULT_TTL_MS);
    stop();
    refreshOld();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe('the disk', () => {
  it('that is full is emptied of old copies, so the next answer is kept', async () => {
    save('offer:1', NOW);
    disk.full = true;
    fetchKey('feed', async () => ({ price: 2 }));
    await tick();
    fetchKey('offer:2', async () => ({ price: 3 }));
    await tick();
    expect([...disk.rows.keys()]).toEqual([`${CACHE_PREFIX}offer:2`]);
  });

  it('keeps the oldest copy while its screen is open (Home under forty offer pages)', async () => {
    subscribe('feed:last', () => {});
    save('feed:last', NOW - 1000);
    for (let i = 0; i < MAX_ENTRIES; i++) save(`offer:${i}`, NOW - 500 + i);
    fetchKey('offer:new', async () => ({ price: 3 }));
    await tick();
    expect(disk.rows.size).toBe(MAX_ENTRIES);
    expect(disk.rows.has(`${CACHE_PREFIX}feed:last`)).toBe(true);
    expect(disk.rows.has(`${CACHE_PREFIX}offer:0`)).toBe(false);
  });
});
