// «Για σένα»: the home rail built from the phone's own taste (lib/taste).
// The profile is summarised and posted to /api/v1/for-you; the server stores
// nothing. The rail exists only when the server says there is enough data.
//
// Rail memory (on the phone): how many app days an offer was shown in the first
// slots and whether it was ever opened from the rail. An offer shown on five
// days and never opened is sent back as `skip` so the rail does not nag.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type DealCard, type FeedSection } from './api';
import { createPersistedStore } from './persisted-store';
import { useSettings } from './settings';
import { dayOf, summarize, getTaste, useTaste } from './taste';
import { useShoppingList } from './shopping-list';

export const SKIP_AFTER_DAYS = 5;
export const RAIL_FIRST = 4; // the cards that count as «shown»
export const RAIL_SIZE = 12;
export const PAGE_SIZE = 40;
const MAX_TRACKED = 400;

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
export const clearRailCounts = () => counts.update(() => EMPTY);

// The last answer, kept in memory so a tab switch or the «Δες περισσότερα»
// page does not flash empty (never written to disk: it follows the taste).
let last: { key: string; deals: DealCard[] } | null = null;

/** The rail's offers: [] while there is not enough data, loading or offline. */
export function useForYou(): { deals: DealCard[]; refresh: () => void } {
  const { myChains, onlyMine } = useSettings();
  const { loaded } = useTaste();
  const { items: listItems } = useShoppingList();
  const only = onlyMine && myChains.length > 0;
  const chainsKey = myChains.join(',');
  const key = `${chainsKey}|${only ? 1 : 0}`;
  const [deals, setDeals] = useState<DealCard[]>(last && last.key === key ? last.deals : []);
  const [tick, setTick] = useState(0);
  const listRef = useRef(listItems);
  useEffect(() => {
    listRef.current = listItems;
  });

  useEffect(() => {
    if (!loaded) return undefined;
    const summary = summarize(getTaste(), Date.now());
    // Fewer than two items can never make a rail (the server needs ≥ 2): no request.
    if (summary.length < 2) return undefined;
    const ctrl = new AbortController();
    const exclude = [...new Set(listRef.current.flatMap((i) => [i.id, i.productId].filter((x): x is string => !!x)))].slice(0, 300);
    void (async () => {
      await counts.update((c) => c); // wait until the rail memory is read
      try {
        const res = await api.forYou({
          items: summary,
          chains: myChains.length ? myChains : undefined,
          only: only || undefined,
          exclude: exclude.length ? exclude : undefined,
          skip: skipIds(counts.get()).slice(0, 300),
          limit: PAGE_SIZE,
        });
        if (ctrl.signal.aborted) return;
        last = { key, deals: res.deals };
        setDeals(res.deals);
      } catch {
        // Offline or a server hiccup: keep what is shown; no rail is the safe default.
      }
    })();
    return () => ctrl.abort();
    // myChains is covered by `key`; the rest are read at call time on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, key, tick]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  return { deals: last && last.key === key ? deals : [], refresh };
}

/** The rail as a feed section: first RAIL_SIZE offers, «Δες περισσότερα» for the rest. */
export function forYouSection(deals: DealCard[]): FeedSection | null {
  if (deals.length === 0) return null;
  return {
    id: 'for-you',
    title: 'Για σένα',
    subtitle: 'Από όσα σε ενδιαφέρουν',
    seeAll: deals.length > RAIL_SIZE ? { screen: 'for-you' } : null,
    deals: deals.slice(0, RAIL_SIZE),
  };
}

/** Where it sits in the server's rails: right after «Τα βασικά της εβδομάδας»
 *  (else after the biggest-savings rail, else third). */
export function insertForYou(sections: FeedSection[], rail: FeedSection | null): FeedSection[] {
  if (!rail) return sections;
  const at = (id: string) => sections.findIndex((s) => s.id === id);
  const after = at('essentials') >= 0 ? at('essentials') : at('drops-staples') >= 0 ? at('drops-staples') : Math.min(1, sections.length - 1);
  return [...sections.slice(0, after + 1), rail, ...sections.slice(after + 1)];
}
