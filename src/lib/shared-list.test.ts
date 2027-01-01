import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Next's cache as shared-list needs it: one entry per key, a tag marks entries
// stale (the old copy answers, the new one is built meanwhile).
const cache = vi.hoisted(() => ({
  entries: new Map<string, { value: unknown; at: number }>(),
  stale: new Map<string, number>(),
  options: new Map<string, { tags: string[]; revalidate: number }>(),
  reads: 0,
}));
vi.mock('next/cache', () => ({
  unstable_cache: (build: (...a: unknown[]) => Promise<unknown>, parts: string[], options: { tags: string[]; revalidate: number }) => {
    cache.options.set(parts.at(-1)!, options);
    return async (...args: unknown[]) => {
      cache.reads++;
      const key = JSON.stringify([parts, args]);
      const store = async () => { const value = await build(...args); cache.entries.set(key, { value, at: Date.now() }); return value; };
      const entry = cache.entries.get(key);
      if (!entry) return store();
      if (options.tags.some((t) => (cache.stale.get(t) ?? 0) > entry.at)) void store();
      return entry.value;
    };
  },
}));
vi.mock('@/lib/prisma', () => ({ default: {} }));

import { athensDay, forgetCopies, LISTS_TAG, listBuildTimes, listTag, ON_DEMAND_TAG, pack, sharedList, unpack } from './shared-list';

const settle = () => vi.advanceTimersByTimeAsync(5);
let n = 0;
const name = () => `test-${++n}`;

beforeEach(() => { vi.useFakeTimers({ now: new Date('2026-12-22T10:00:00Z') }); forgetCopies(); });
afterEach(() => vi.useRealTimers());

describe('sharedList', () => {
  it('packs small and comes back the same, Greek included', () => {
    const value = Array.from({ length: 200 }, (_, i) => ({ name: `Φέτα ΔΩΔΩΝΗ ΠΟΠ ${i}`, price: 7.99, old: null }));
    const packed = pack(value);
    expect(unpack(packed)).toEqual(value);
    expect(packed.length).toBeLessThan(JSON.stringify(value).length / 5);
  });

  it('a new day in Athens is a new list: offers end at midnight', async () => {
    expect(athensDay(new Date('2026-12-22T21:59:00Z'))).toBe('2026-12-22');
    expect(athensDay(new Date('2026-12-22T22:01:00Z'))).toBe('2026-12-23');
    const build = vi.fn(async () => athensDay());
    for (const inMemory of [false, true]) {
      build.mockClear();
      vi.setSystemTime(new Date('2026-12-22T21:59:50Z'));
      const list = sharedList(name(), build, { warmed: true, inMemory });
      expect([await list(), await list()]).toEqual(['2026-12-22', '2026-12-22']);
      expect(build).toHaveBeenCalledTimes(1);
      vi.setSystemTime(new Date('2026-12-22T22:00:10Z'));
      expect(await list()).toBe('2026-12-23');
    }
  });

  it('a page kept as HTML asks the cache each time, never this server\'s memory', async () => {
    const list = sharedList(name(), async () => 'prices', { warmed: true, inMemory: true });
    await list();
    const before = cache.reads;
    await list();
    expect(cache.reads).toBe(before); // from memory: Next hears nothing of it
    expect([await list.stored(), await list.stored()]).toEqual(['prices', 'prices']);
    expect(cache.reads).toBe(before + 2);
  });

  it('a list nobody rebuilds expires at once after an import; a main list has its own tag', () => {
    const [shelf, main] = [name(), name()];
    sharedList(shelf, async () => 1);
    sharedList(main, async () => 1, { warmed: true });
    expect(cache.options.get(shelf)!.tags).toEqual([LISTS_TAG, ON_DEMAND_TAG]);
    expect(cache.options.get(main)!.tags).toEqual([LISTS_TAG, listTag(main)]);
    expect(cache.options.get(shelf)!.revalidate).toBeLessThan(cache.options.get(main)!.revalidate);
  });

  it('visitors arriving together start one build', async () => {
    const build = vi.fn(async (x: string) => { await new Promise((r) => setTimeout(r, 2)); return x; });
    const list = sharedList(name(), build);
    const all = Promise.all([list('a'), list('a'), list('b')]);
    await settle();
    expect(await all).toEqual(['a', 'a', 'b']);
    expect(build).toHaveBeenCalledTimes(2);
  });

  it('says how old the oldest part of a main list is, never newer than what it read', async () => {
    const [main, shelf] = [name(), name()];
    const list = sharedList(main, async (part: string) => part, { warmed: true });
    const t0 = Date.now();
    await list('dairy');
    vi.setSystemTime(t0 + 60_000);
    await list('drinks');
    await sharedList(shelf, async () => 1)();
    expect(listBuildTimes()).toEqual({ [main]: t0 - 1_000 }); // may have joined a read one second old
    forgetCopies();
    expect(listBuildTimes()).toEqual({});
  });

  it('memory: answers without the cache, and gives the new prices within 30 seconds of a refresh', async () => {
    let price = 1;
    const list = sharedList(name(), async () => price, { warmed: true, inMemory: true });
    expect(await list()).toBe(1);
    const reads = cache.reads;
    expect(await list()).toBe(1);
    expect(cache.reads).toBe(reads);

    price = 2;
    cache.stale.set(LISTS_TAG, Date.now() + 1);
    await vi.advanceTimersByTimeAsync(10);
    const seen: number[] = [];
    for (let s = 0; s <= 65; s += 5) { seen.push(await list()); await vi.advanceTimersByTimeAsync(5_000); }
    expect(seen[0]).toBe(1);
    expect(seen.at(-1)).toBe(2);
    expect(seen.lastIndexOf(1) * 5).toBeLessThanOrEqual(60); // one check finds the refresh, the next the new copy
    const after = cache.reads;
    await list(); await list();
    expect(cache.reads).toBe(after);
  });

  it('memory: a list in parts, opened by several visitors at once, is read and written once per part', async () => {
    const build = vi.fn(async (part: number) => { await new Promise((r) => setTimeout(r, 2)); return part; });
    const list = sharedList(name(), build, { warmed: true, inMemory: true });
    const parts = Array.from({ length: 18 }, (_, i) => i);
    const before = cache.reads;
    const visitors = Promise.all([1, 2, 3].map(() => Promise.all(parts.map((p) => list(p)))));
    await settle();
    expect(await visitors).toEqual([parts, parts, parts]);
    expect(cache.reads - before).toBe(18 + 1); // one more: when the lists were last refreshed
    expect(build).toHaveBeenCalledTimes(18);
  });

  it('memory: a read that failed is not remembered', async () => {
    const build = vi.fn(async () => 'ok').mockRejectedValueOnce(new Error('no connection'));
    const list = sharedList(name(), build, { warmed: true, inMemory: true });
    await expect(list()).rejects.toThrow('no connection');
    expect(await list()).toBe('ok');
  });
});
