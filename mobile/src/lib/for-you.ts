// «Για σένα»: a home section for everyone (owner 2026-12-15), built from the
// phone's own taste (lib/taste). The profile is summarised and posted to
// /api/v1/for-you; the server stores nothing. A new shopper gets the week's
// best everyday deals that the rows above do not already show; once the
// server says the taste is known (`personal` ≥ TOP_AFTER), the row moves to
// the top of the home and is led by their own products.
//
// Rail memory (on the phone): how many app days an offer was shown on the
// row's first page and whether it was ever opened from it. An offer shown on
// five days and never opened is sent back as `skip` so the row does not nag.
// «×» («Δεν θα το ξαναδείς εδώ») is kept on the phone too and sent as
// `exclude`, so a hidden product never comes back, and as `hidden`, so its near
// twin does not take the place (Jacobs Φουντούκι → Jacobs Βανίλια, tester r11).
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { api, type DealCard, type FeedSection } from './api';
import { createPersistedStore } from './persisted-store';
import { useSettings } from './settings';
import { dayOf, summarize, getTaste, useTaste, withKept } from './taste';
import { useShoppingList } from './shopping-list';

export const SKIP_AFTER_DAYS = 5;
export const RAIL_FIRST = 6; // the row's first page (3 × 2): the cards that count as «shown»
export const RAIL_SIZE = 12;
export const PAGE_SIZE = 40;
// Personal picks needed before the row moves to the top of the home.
export const TOP_AFTER = 6;
export const MAX_HIDDEN = 200; // the server's limit for `hidden` too
const MAX_TRACKED = 400;
const MAX_IDS = 300; // the server's limit per id list
// The home's headline rows (server ids): «Για σένα» goes after them for a new
// shopper, and their offers are never repeated as discovery.
export const HEADLINE_IDS = ['essentials', 'popular', 'drops-staples', 'drops'];

type Seen = { days: number; last: string };
export type RailCounts = { seen: Record<string, Seen>; tapped: string[] };
const EMPTY: RailCounts = { seen: {}, tapped: [] };

/** Pure: +1 shown-day for each id, once per app day. */
export function noteShown(counts: RailCounts, ids: string[], day: string): RailCounts {
  let seen = counts.seen;
  for (const id of ids) {
    const prev = seen[id];
    if (prev?.last === day) continue;
    seen = { ...seen, [id]: { days: (prev?.days ?? 0) + 1, last: day } };
  }
  if (seen === counts.seen) return counts;
  const keys = Object.keys(seen);
  if (keys.length > MAX_TRACKED) {
    const keep = keys.sort((a, b) => (seen[b].last < seen[a].last ? -1 : seen[b].last > seen[a].last ? 1 : 0)).slice(0, MAX_TRACKED);
    seen = Object.fromEntries(keep.map((k) => [k, seen[k]]));
  }
  return { ...counts, seen };
}

/** Pure: an offer opened from the rail is never skipped again. */
export function noteTapped(counts: RailCounts, id: string): RailCounts {
  return counts.tapped.includes(id) ? counts : { ...counts, tapped: [...counts.tapped, id].slice(-MAX_TRACKED) };
}

/** Pure: offers shown on ≥ 5 days and never opened. */
export function skipIds(counts: RailCounts): string[] {
  const tapped = new Set(counts.tapped);
  return Object.entries(counts.seen)
    .filter(([id, s]) => s.days >= SKIP_AFTER_DAYS && !tapped.has(id))
    .map(([id]) => id);
}

function sanitize(raw: unknown): RailCounts {
  const r = (raw ?? {}) as Partial<RailCounts>;
  const seen: Record<string, Seen> = {};
  if (r.seen && typeof r.seen === 'object') {
    for (const [k, v] of Object.entries(r.seen)) {
      const s = v as Partial<Seen> | null;
      if (s && Number.isFinite(s.days) && typeof s.last === 'string') seen[k] = { days: s.days!, last: s.last };
    }
  }
  return { seen, tapped: Array.isArray(r.tapped) ? r.tapped.filter((x): x is string => typeof x === 'string') : [] };
}

const counts = createPersistedStore<RailCounts>('prosfores-pantou:for-you-rail:v1', EMPTY, sanitize);

export const noteRailShown = (ids: string[]) => void counts.update((c) => noteShown(c, ids, dayOf(Date.now())));
export const noteRailTap = (id: string) => void counts.update((c) => noteTapped(c, id));

// ---------- «×»: hidden from «Για σένα» ----------

export type HiddenEntry = { key: string; at: number };
type Hideable = { id: string; productId: string | null };

/** A product is hidden as a product (every store); an unmatched offer by itself. */
export const hiddenKey = (d: Hideable) => d.productId ?? d.id;

/** Pure: newest first, no duplicates, at most MAX_HIDDEN. */
export function addHidden(list: HiddenEntry[], key: string, now: number): HiddenEntry[] {
  return [{ key, at: now }, ...list.filter((h) => h.key !== key)].slice(0, MAX_HIDDEN);
}
export const removeHidden = (list: HiddenEntry[], key: string): HiddenEntry[] => list.filter((h) => h.key !== key);

function sanitizeHidden(raw: unknown): HiddenEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((h): h is HiddenEntry => !!h && typeof h.key === 'string' && Number.isFinite(h.at))
    .slice(0, MAX_HIDDEN);
}

const NO_HIDDEN: HiddenEntry[] = [];
const hidden = createPersistedStore<HiddenEntry[]>('prosfores-pantou:for-you-hidden:v1', NO_HIDDEN, sanitizeHidden);

export const hideFromForYou = (d: Hideable) => void hidden.update((h) => addHidden(h, hiddenKey(d), Date.now()));
export const unhideFromForYou = (d: Hideable) => void hidden.update((h) => removeHidden(h, hiddenKey(d)));

/** The keys hidden on this phone (for the «Δεν θα το ξαναδείς εδώ» panel). */
export function useHiddenForYou(): Set<string> {
  const list = useSyncExternalStore(hidden.subscribe, hidden.get, hidden.get);
  return useMemo(() => new Set(list.map((h) => h.key)), [list]);
}

/** Pure: what the server must leave out — hidden first (they must never come
 *  back), then what is already in the shopping list; unique, at most 300. */
export function buildExclude(hiddenList: HiddenEntry[], list: { id: string; productId?: string | null }[]): string[] {
  const out = [...hiddenList.map((h) => h.key), ...list.flatMap((i) => [i.id, i.productId].filter((x): x is string => !!x))];
  return [...new Set(out)].slice(0, MAX_IDS);
}

/** Pure: the offers and products on the home's headline rows (never repeated
 *  as discovery). */
export function shownIds(sections: FeedSection[]): string[] {
  const out = sections
    .filter((s) => HEADLINE_IDS.includes(s.id))
    .flatMap((s) => s.deals.flatMap((d) => (d.productId ? [d.id, d.productId] : [d.id])));
  return [...new Set(out)].slice(0, MAX_IDS);
}

// ---------- loading ----------

// The last answer, kept in memory so a tab switch or the «Όλες» page does not
// flash empty (never written to disk: it follows the taste). `shown` is the
// home's latest, so the «Όλες» page asks for the same list as the home row.
type Last = { key: string; deals: DealCard[]; personal: number };
let last: Last | null = null;
let lastShown: string[] = [];

// «Καθαρισμός ιστορικού» empties the memory, and the row of the old taste goes
// with it: it stayed on Αρχική until the next pull to refresh (tester r10).
let wipes = 0;
const wipeListeners = new Set<() => void>();
const onWipe = (l: () => void) => {
  wipeListeners.add(l);
  return () => void wipeListeners.delete(l);
};
const wipeCount = () => wipes;
const askAgain = () => {
  last = null;
  wipes += 1;
  wipeListeners.forEach((l) => l());
};
export async function clearForYou() {
  const back = await Promise.all([counts.clear(), hidden.clear()]);
  askAgain();
  return async () => {
    await Promise.all(back.map((undo) => undo()));
    askAgain();
  };
}

export type ForYou = {
  deals: DealCard[];
  personal: number;
  /** No answer yet for these stores (first load). */
  loading: boolean;
  /** The last request failed and there is nothing to show. */
  failed: boolean;
  refresh: () => void;
};

/** «Για σένα»: [] while loading or offline. `shown` (the home) = ids already
 *  on its headline rows; `ready: false` waits for them. */
export function useForYou(opts: { shown?: string[]; ready?: boolean } = {}): ForYou {
  const { myChains, onlyMine } = useSettings();
  const { loaded } = useTaste();
  const { items: listItems } = useShoppingList();
  const only = onlyMine && myChains.length > 0;
  const chainsKey = myChains.join(',');
  const wiped = useSyncExternalStore(onWipe, wipeCount, wipeCount);
  const key = `${chainsKey}|${only ? 1 : 0}|${wiped}`;
  const [state, setState] = useState<Last | null>(last && last.key === key ? last : null);
  const [tick, setTick] = useState(0);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const listRef = useRef(listItems);
  useEffect(() => {
    listRef.current = listItems;
  });
  const ready = opts.ready ?? true;
  const shownKey = opts.shown ? opts.shown.join(',') : null;

  useEffect(() => {
    if (!loaded || !ready) return undefined;
    if (shownKey != null) lastShown = shownKey ? shownKey.split(',') : [];
    const ctrl = new AbortController();
    void (async () => {
      await counts.update((c) => c); // wait until the rail memory is read
      await hidden.update((h) => h); // … and the hidden products
      const exclude = buildExclude(hidden.get(), listRef.current);
      try {
        const res = await api.forYou({
          items: summarize(withKept(getTaste(), listRef.current, Date.now()), Date.now()),
          chains: myChains.length ? myChains : undefined,
          only: only || undefined,
          exclude: exclude.length ? exclude : undefined,
          hidden: hidden.get().length ? hidden.get().map((h) => h.key) : undefined,
          skip: skipIds(counts.get()).slice(0, MAX_IDS),
          limit: PAGE_SIZE,
          fill: true,
          shown: lastShown.length ? lastShown : undefined,
        });
        if (ctrl.signal.aborted) return;
        last = { key, deals: res.deals, personal: res.personal ?? 0 };
        setState(last);
        setFailedKey(null);
      } catch {
        // Offline or a server hiccup: keep what is shown.
        if (!ctrl.signal.aborted) setFailedKey(key);
      }
    })();
    return () => ctrl.abort();
    // myChains is covered by `key`; the rest are read at call time on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, ready, key, shownKey, tick]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  const cur = state && state.key === key ? state : null;
  const failed = !cur && failedKey === key;
  return { deals: cur?.deals ?? [], personal: cur?.personal ?? 0, loading: !cur && !failed, failed, refresh };
}

/** The row as a feed section: the first RAIL_SIZE offers, «Όλες» for the rest. */
export function forYouSection(deals: DealCard[]): FeedSection | null {
  if (deals.length === 0) return null;
  return {
    id: 'for-you',
    title: 'Για σένα',
    subtitle: null,
    seeAll: deals.length > RAIL_SIZE ? { screen: 'for-you' } : null,
    deals: deals.slice(0, RAIL_SIZE),
  };
}

/** No product twice on the home: the rows BELOW «Για σένα» leave out what it
 *  shows (their own milk on top and again in «Τα βασικά» looked careless). A
 *  row left with fewer than ROW_MIN cards is dropped rather than shown thin. */
export const ROW_MIN = 3;
export function withoutRepeats(sections: FeedSection[]): FeedSection[] {
  const at = sections.findIndex((s) => s.id === 'for-you');
  if (at < 0) return sections;
  const keys = new Set(sections[at].deals.flatMap((d) => (d.productId ? [d.id, d.productId] : [d.id])));
  const out: FeedSection[] = [];
  sections.forEach((s, i) => {
    if (i <= at) {
      out.push(s);
      return;
    }
    const deals = s.deals.filter((d) => !keys.has(d.id) && !(d.productId && keys.has(d.productId)));
    if (deals.length === s.deals.length) out.push(s);
    else if (deals.length >= ROW_MIN) out.push({ ...s, deals });
  });
  return out;
}

/** Where the row sits (owner 2026-12-15): first once the taste is known, else
 *  right after the headline rows (4th on today's home). */
export function insertForYou(sections: FeedSection[], rail: FeedSection | null, top: boolean): FeedSection[] {
  if (!rail) return sections;
  if (top) return [rail, ...sections];
  let after = -1;
  sections.forEach((s, i) => {
    if (HEADLINE_IDS.includes(s.id)) after = i;
  });
  if (after < 0) after = Math.min(2, sections.length - 1);
  return [...sections.slice(0, after + 1), rail, ...sections.slice(after + 1)];
}
