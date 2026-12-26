// How old the offers on screen may get. Pure, so the nights are tested without
// a phone. A list left open in the evening came back next morning with
// yesterday's offers and «Λήγει αύριο» (review 2026-12-25).
import { formatFullDate } from '@shared/expiry-label';

export const MAX_AGE_MS = 3 * 60 * 60 * 1000;

/** The day in Athens («25/12/2026»): offers begin and end there at midnight. */
export const dayOf = (at: number): string => formatFullDate(new Date(at).toISOString()) ?? '';

/** Read too long ago, on another day, or by a clock that has been set back since. */
export const isOutdated = (loadedAt: number | null, now: number): boolean =>
  loadedAt !== null && (now - loadedAt > MAX_AGE_MS || now < loadedAt || dayOf(loadedAt) !== dayOf(now));

/** Whether offers are read again when the shopper comes back to them: never over a request that is on its way. */
export const shouldRenew = (at: { shown: boolean; busy: boolean; loadedAt: number | null }, now: number): boolean =>
  at.shown && !at.busy && isOutdated(at.loadedAt, now);

/** They could not be read again and stay: `stale` (the banner with their date) when they are of an earlier day. */
export const keptAfterFailure = <T extends { loadedAt: number | null }>(kept: T, now: number): T & { stale: boolean } =>
  ({ ...kept, stale: kept.loadedAt !== null && dayOf(kept.loadedAt) !== dayOf(now) });

/**
 * A moment of today that stays the same until the day changes, for labels that
 * count days. The day is looked up at most once a minute: every card asks.
 */
export function makeToday(clock: () => number): () => number {
  let today = clock();
  let checked = today;
  return () => {
    const now = clock();
    if (now < checked || now - checked >= 60_000) {
      checked = now;
      if (dayOf(now) !== dayOf(today)) today = now;
    }
    return today;
  };
}
