// What this shopper likes, learned on the phone and never stored anywhere else
// (owner 2026-12-14: «a FOR YOU section, personalised on what customers like and
// look at more … only after getting enough data on them, NOT from one click
// that could be a mistake»).
//
// The unit is an ITEM the shopper touched (a product, an offer, or a «kind»
// from a search chip). Each interaction adds weight; a mis-tap adds nothing.
// Only a summary of the strongest items ever leaves the phone, in the request of
// POST /api/v1/for-you; the server stores nothing. The activation rule («enough
// data?») lives on the server (src/lib/for-you.ts) so it can change without an
// app update; this file only measures honestly.
import { useSyncExternalStore } from 'react';
import { createPersistedStore } from './persisted-store';

export type TasteKind = 'view' | 'list' | 'tick' | 'heart' | 'type';

// Points per interaction. A view is worth 0 under 3 s (a mis-tap), 1 from 3 s,
// 2 beyond 10 s (see dwellPoints); the strong acts are deliberate.
export const TASTE_WEIGHTS = { list: 3, tick: 3, heart: 4, type: 2 } as const;
export const STRONG_KINDS: ReadonlySet<TasteKind> = new Set(['list', 'tick', 'heart']);
export const DWELL_MIN_MS = 3_000;
export const DWELL_LONG_MS = 10_000;
// A page left open for minutes is a phone put down, not interest.
export const DWELL_IDLE_MS = 5 * 60_000;

export const HALF_LIFE_MS = 21 * 86_400_000;
export const MAX_ITEMS = 300;
export const MAX_DAYS = 30;
export const SEND_MAX = 150;
// Buy-again (2026-12-15): the days a product was ticked off the list, one per
// day, the last MAX_TICKS. Two ticks give the usual gap; the server puts a
// product that is due again first and one just bought lower.
export const MAX_TICKS = 8;
const DAY_MS = 86_400_000;

export function dwellPoints(ms: number): number {
  if (!Number.isFinite(ms) || ms < DWELL_MIN_MS || ms > DWELL_IDLE_MS) return 0;
  return ms > DWELL_LONG_MS ? 2 : 1;
}

export type TasteItem = {
  /** productId ?? 'o:' + offerId (or 't:' + type for a kind). */
  key: string;
  offerId: string | null;
  productId: string | null;
  title: string;
  category: string | null;
  chain: string | null;
  /** browse-tree type key, only on a kind item. */
  type?: string | null;
  /** Score as of lastAt; read it through decayedScore(). */
  score: number;
  lastAt: number;
  /** Distinct local days (YYYY-MM-DD) with a counted interaction, newest last, max 30. */
  days: string[];
  /** Deliberate acts: list, tick, heart. */
  strong: number;
  /** When it was ticked as bought: one time per day, oldest first, max 8. */
  ticks?: number[];
};

export type TasteTarget = {
  offerId?: string | null;
  productId?: string | null;
  /** Stable id of something with neither (a store item that is not matched). */
  ref?: string | null;
  title?: string | null;
  category?: string | null;
  chain?: string | null;
  type?: string | null;
};

export const decayedScore = (it: Pick<TasteItem, 'score' | 'lastAt'>, now: number): number =>
  it.score * Math.pow(0.5, Math.max(0, now - it.lastAt) / HALF_LIFE_MS);

export function dayOf(now: number): string {
  const d = new Date(now);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function keyOf(t: TasteTarget): string | null {
  if (t.type && !t.productId && !t.offerId) return `t:${t.type}`;
  if (t.productId) return t.productId;
  if (t.offerId) return `o:${t.offerId}`;
  if (t.ref) return `r:${t.ref}`;
  return null;
}

/** Pure: the items after one interaction worth `points`. Zero points change nothing. */
export function applyInteraction(items: TasteItem[], target: TasteTarget, kind: TasteKind, points: number, now: number): TasteItem[] {
  const key = keyOf(target);
  if (!key || !(points > 0)) return items;
  const prev = items.find((i) => i.key === key);
  const day = dayOf(now);
  const days = prev ? (prev.days.includes(day) ? prev.days : [...prev.days, day].slice(-MAX_DAYS)) : [day];
  const next: TasteItem = {
    key,
    offerId: target.offerId ?? prev?.offerId ?? null,
    productId: target.productId ?? prev?.productId ?? null,
    title: (target.title || prev?.title || '').slice(0, 200),
    category: target.category ?? prev?.category ?? null,
    chain: target.chain ?? prev?.chain ?? null,
    ...(target.type ? { type: target.type } : prev?.type ? { type: prev.type } : {}),
    score: (prev ? decayedScore(prev, now) : 0) + points,
    lastAt: now,
    days,
    strong: (prev?.strong ?? 0) + (STRONG_KINDS.has(kind) ? 1 : 0),
  };
  if (kind === 'tick') {
    const ticks = prev?.ticks ?? [];
    const last = ticks[ticks.length - 1];
    // Tick, untick, tick again the same day is one purchase.
    next.ticks = last != null && dayOf(last) === day ? ticks : [...ticks, now].slice(-MAX_TICKS);
  } else if (prev?.ticks) {
    next.ticks = prev.ticks;
  }
  const all = prev ? items.map((i) => (i === prev ? next : i)) : [...items, next];
  if (all.length <= MAX_ITEMS) return all;
  // Drop the weakest so a long-lived profile cannot grow without bound.
  return [...all].sort((a, b) => decayedScore(b, now) - decayedScore(a, now)).slice(0, MAX_ITEMS);
}

export type ForYouItem = {
  productId?: string;
  offerId?: string;
  title: string;
  category?: string;
  chain?: string;
  type?: string;
  score: number;
  days: number;
  strong: number;
  every?: number;
  since?: number;
};

const median = (xs: number[]) => {
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
const round1 = (x: number) => Math.round(x * 10) / 10;

/** The usual gap between purchases (median, days) and the days since the last
 *  one — only with two ticks or more. */
export function cycleOf(ticks: number[] | undefined, now: number): { every: number; since: number } | null {
  if (!ticks || ticks.length < 2) return null;
  const gaps = ticks.slice(1).map((t, i) => (t - ticks[i]) / DAY_MS);
  const every = round1(Math.min(180, Math.max(1, median(gaps))));
  const since = round1(Math.min(365, Math.max(0, (now - ticks[ticks.length - 1]) / DAY_MS)));
  return { every, since };
}

// A thing still waiting in the shopping list on another day was no mistaken tap: it
// counts as wanted a second time. Without this, dog food put in the list once stayed
// unknown until it was ticked as bought (persona test r11).
export const KEPT_POINTS = 2;
/** Pure: the items as they count today, with what the list still holds. Nothing is stored. */
export function withKept(items: TasteItem[], list: readonly { id: string; productId?: string | null; checked?: boolean }[], now: number): TasteItem[] {
  const today = dayOf(now);
  const waiting = new Set(list.filter((i) => !i.checked).flatMap((i) => [i.productId, `o:${i.id}`, `r:${i.id}`]));
  return items.map((i) => (waiting.has(i.key) && i.days.length === 1 && i.days[0] !== today ? { ...i, days: [...i.days, today], score: i.score + KEPT_POINTS } : i));
}

/** The summary the server sees: strongest 150 by decayed score, nothing else. */
export function summarize(items: TasteItem[], now: number, max = SEND_MAX): ForYouItem[] {
  return items
    .map((i) => ({ i, s: decayedScore(i, now) }))
    .filter((x) => x.s >= 0.1)
    .sort((a, b) => b.s - a.s || a.i.key.localeCompare(b.i.key))
    .slice(0, max)
    .map(({ i, s }) => {
      const cycle = cycleOf(i.ticks, now);
      return {
        ...(i.productId ? { productId: i.productId } : {}),
        ...(i.offerId ? { offerId: i.offerId } : {}),
        title: i.title,
        ...(i.category ? { category: i.category } : {}),
        ...(i.chain ? { chain: i.chain } : {}),
        ...(i.type ? { type: i.type } : {}),
        score: Math.round(s * 100) / 100,
        days: i.days.length,
        strong: i.strong,
        // One tick says when it was bought: its kind rests for some days.
        ...(cycle ?? (i.ticks?.length ? { since: round1(Math.min(365, Math.max(0, (now - i.ticks[0]) / DAY_MS))) } : {})),
      };
    });
}

function sanitize(raw: unknown): TasteItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((i): i is TasteItem => !!i && typeof i.key === 'string' && Number.isFinite(i.score) && Number.isFinite(i.lastAt) && Array.isArray(i.days))
    .map((i) => (i.ticks === undefined || (Array.isArray(i.ticks) && i.ticks.every(Number.isFinite)) ? i : { ...i, ticks: undefined }))
    .slice(0, MAX_ITEMS);
}

const EMPTY: TasteItem[] = [];
const store = createPersistedStore<TasteItem[]>('prosfores-pantou:taste.v1', EMPTY, sanitize);

/** Record one deliberate act (list, tick, heart, type chip) now. */
export function noteTaste(kind: Exclude<TasteKind, 'view'>, target: TasteTarget) {
  const pts = TASTE_WEIGHTS[kind];
  const now = Date.now();
  void store.update((items) => applyInteraction(items, target, kind, pts, now));
}

/** A page was left after `dwellMs`: counts only when it was read, not mis-tapped. */
export function noteDwell(target: TasteTarget, dwellMs: number) {
  const pts = dwellPoints(dwellMs);
  if (pts === 0) return;
  const now = Date.now();
  void store.update((items) => applyInteraction(items, target, 'view', pts, now));
}

export const getTaste = () => store.get();
export const clearTaste = () => store.clear();

/** The summary for the request, as of now. */
export const tasteSummary = (now = Date.now()) => summarize(store.get(), now);

export function useTaste() {
  const items = useSyncExternalStore(store.subscribe, store.get, store.get);
  const loaded = useSyncExternalStore(store.subscribe, store.isLoaded, store.isLoaded);
  return { items, loaded };
}
