// A list every shopper sees the same («Τα πιο δημοφιλή», the counts, …), built
// once and kept in Vercel's cache until the prices change.
//
// Why a wrapper and not plain unstable_cache (measured 2026-12-22):
//   • size — Vercel counts cache reads and writes in 8 KB units (free plan:
//     1,000,000 reads and 200,000 writes a month, and it can pause the site
//     above that). One rebuild of the app's home wrote 464 units, one opening
//     of «Για σένα» read 672. Compressed, the same lists are 6-8 times smaller.
//   • lifetime — offers change only when an import or an admin says so, and both
//     refresh the tag. Rebuilding every 5 minutes read the same 18,000 rows
//     again all day. The 6 hours are only a safety net for a lost refresh.
//   • midnight — offers end at midnight in Athens, so the date is part of the
//     key: yesterday's list is never shown today.
//
// A shared list must never be read INSIDE another one: Next skips the cache for
// the inner list and builds it again every time (the «essentials» did that).
//
// Server-only.
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';
import { unstable_cache } from 'next/cache';
import { onceAtATime } from '@/lib/in-flight';
import { READ_SHARE_MS } from '@/lib/live-offers';

/** Every list of offers. After changing offers: revalidateTag(LISTS_TAG, 'max'). */
export const LISTS_TAG = 'deals:default';
/** Lists nobody rebuilds after an import (one search, one shelf): after an import the next reader waits for today's. */
export const ON_DEMAND_TAG = 'deals:on-demand';
/** How long the previous copy of a main list may be shown while the new one is built. */
export const STALE_SECONDS = 600;
/** One list by its name. */
export const listTag = (name: string): string => `list:${name}`;

const SIX_HOURS = 6 * 3600;
// Nobody checks these after an import (the main lists: api/warm-lists), so a
// shelf read while the prices were changing must not stay for long.
const ONE_HOUR = 3600;

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens', year: 'numeric', month: '2-digit', day: '2-digit' });
/** Today in Athens, «2026-12-22». */
export const athensDay = (at: Date = new Date()): string => dayFormat.format(at);

// Level 5: as fast as gzip and a third smaller on these lists.
const LEVEL = { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } };
export const pack = (value: unknown): string => brotliCompressSync(JSON.stringify(value), LEVEL).toString('base64');
export const unpack = <T>(packed: string): T => JSON.parse(brotliDecompressSync(Buffer.from(packed, 'base64')).toString('utf8')) as T;

/** `at`: what the list shows is at least this new (ms since 1970). */
type Built<R> = { at: number; value: R };

// Next starts one build per VISITOR while the old copy is shown; together they
// would fill the 5 database connections.
const buildOnce = (key: string, build: () => Promise<unknown>): Promise<string> =>
  onceAtATime(key, async () => {
    const at = Date.now() - READ_SHARE_MS;
    return pack({ at, value: await build() });
  });

// ── This server's own memory, for the big lists the app reads at every opening
// («Για σένα» cannot come from the edge cache, it is personal). A copy is good
// while the lists have not been refreshed since it was built; one tiny entry,
// renewed together with the lists, says when that was.
const CHECK_EVERY_MS = 30_000;
const MAX_COPIES = 60;
const copies = new Map<string, Built<unknown> & { readAt: number }>();
const refreshedAt = unstable_cache(async () => Date.now(), ['shared-list', 'refreshed-at'], { tags: [LISTS_TAG], revalidate: SIX_HOURS });
let checked = { at: 0, refreshed: 0 };

async function lastRefresh(): Promise<number> {
  if (Date.now() - checked.at <= CHECK_EVERY_MS) return checked.refreshed;
  // Asked by the 18 parts of «Για σένα» together: one read answers them all.
  const refreshed = await onceAtATime('shared-list:refreshed-at', refreshedAt);
  checked = { refreshed, at: Date.now() };
  return refreshed;
}

// How new each main list was when this server last read it: that is how the
// refresh job knows that the new copy is in place (api/warm-lists).
const builtAt = new Map<string, { name: string; at: number }>();
/** Per list the oldest of its parts («Για σένα» has one per category). */
export function listBuildTimes(): Record<string, number> {
  const times: Record<string, number> = {};
  for (const { name, at } of builtAt.values()) times[name] = Math.min(times[name] ?? Infinity, at);
  return times;
}

/** Read every list from the cache again, not from this server's memory (lib/warm-lists). */
export function forgetCopies(): void {
  copies.clear();
  builtAt.clear();
  checked = { at: 0, refreshed: 0 };
}

type Options = {
  /** The refresh job rebuilds it after every import (lib/warm-lists): for that minute the previous copy may still be shown. */
  warmed?: boolean;
  /**
   * Also keep it in this server's memory. Callers must not change what they
   * get, and a page kept as HTML asks with `.stored()`: reading from memory
   * does not tell Next that the page depends on this list.
   */
  inMemory?: boolean;
};

/**
 * `name` is the cache key: unique, and with a new version when the shape changes.
 * Dates come back as ISO strings, as from any cache.
 */
export function sharedList<A extends unknown[], R>(
  name: string,
  build: (...args: A) => Promise<R>,
  { warmed = false, inMemory = false }: Options = {},
): ((...args: A) => Promise<R>) & { stored: (...args: A) => Promise<R> } {
  const cached = unstable_cache(
    (day: string, ...args: A) => buildOnce(JSON.stringify([name, day, args]), () => build(...args)),
    ['shared-list', name],
    { tags: warmed ? [LISTS_TAG, listTag(name)] : [LISTS_TAG, ON_DEMAND_TAG], revalidate: warmed ? SIX_HOURS : ONE_HOUR },
  );
  const list = async (...args: A) => {
    const day = athensDay();
    const key = JSON.stringify([name, day, args]);
    if (inMemory) {
      const refreshed = await lastRefresh();
      const copy = copies.get(key) as (Built<R> & { readAt: number }) | undefined;
      // Built before the last refresh: the new one may be ready by now, look
      // for it every 30 seconds. (100 ms: the clocks of two servers.)
      if (copy && (copy.at >= refreshed - READ_SHARE_MS - 100 || Date.now() - copy.readAt < CHECK_EVERY_MS)) return copy.value;
    }
    // Visitors who arrive together on an empty cache share the build (buildOnce),
    // but Next lets each of them write the same entry; shared from here it is one
    // read and one write. Not for the other lists: a page kept as HTML must read
    // them itself to depend on them.
    const read = () => cached(day, ...args);
    const built = unpack<Built<R>>(await (inMemory ? onceAtATime(`read:${key}`, read) : read()));
    if (warmed) builtAt.set(key, { name, at: built.at });
    if (inMemory) {
      copies.delete(key);
      copies.set(key, { ...built, readAt: Date.now() });
      if (copies.size > MAX_COPIES) copies.delete(copies.keys().next().value!);
    }
    return built.value;
  };
  // Never from memory: the home page kept the previous basics for as long as the page
  // itself was kept (found 2027-01-01, before it was made to last an hour).
  const stored = async (...args: A) => unpack<Built<R>>(await cached(athensDay(), ...args)).value;
  return Object.assign(list, { stored });
}
