import { describe, expect, it } from 'vitest';
import { MAX_AGE_MS, isOutdated, keptAfterFailure, makeToday, shouldRenew } from './offers-age';

const at = (iso: string) => new Date(iso).getTime();
const EVENING = at('2026-12-24T21:30:00Z'); // 23:30 in Athens
const AFTER_MIDNIGHT = at('2026-12-24T22:05:00Z'); // 00:05 the next day there

describe('isOutdated', () => {
  it('is true on another day in Athens, or after three hours', () => {
    expect(isOutdated(EVENING, EVENING + 10 * 60_000)).toBe(false);
    expect(isOutdated(EVENING, AFTER_MIDNIGHT)).toBe(true);
    const morning = at('2026-12-24T07:00:00Z');
    expect(isOutdated(morning, morning + MAX_AGE_MS)).toBe(false);
    expect(isOutdated(morning, morning + MAX_AGE_MS + 1)).toBe(true);
  });
  it('is false before the first answer, true when the clock was set back', () => {
    expect(isOutdated(null, EVENING)).toBe(false);
    expect(isOutdated(EVENING, EVENING - 1000)).toBe(true);
  });
});

describe('shouldRenew', () => {
  const old = { shown: true, busy: false, loadedAt: EVENING };
  it('only for old offers on screen, with nothing on its way', () => {
    expect(shouldRenew(old, AFTER_MIDNIGHT)).toBe(true);
    expect(shouldRenew({ ...old, busy: true }, AFTER_MIDNIGHT)).toBe(false);
    expect(shouldRenew({ ...old, shown: false }, AFTER_MIDNIGHT)).toBe(false);
    expect(shouldRenew(old, EVENING + 1000)).toBe(false);
  });
});

describe('keptAfterFailure', () => {
  it('offers of an earlier day get the banner, this morning’s do not', () => {
    expect(keptAfterFailure({ loadedAt: EVENING }, AFTER_MIDNIGHT).stale).toBe(true);
    const morning = at('2026-12-24T07:00:00Z');
    expect(keptAfterFailure({ loadedAt: morning }, morning + 2 * MAX_AGE_MS).stale).toBe(false);
    expect(keptAfterFailure({ loadedAt: null }, morning).stale).toBe(false);
  });
});

describe('makeToday', () => {
  it('is one value all day and another after midnight in Athens', () => {
    let now = EVENING;
    const today = makeToday(() => now);
    expect(today()).toBe(EVENING);
    now = EVENING + 20 * 60_000; // 23:50
    expect(today()).toBe(EVENING);
    now = AFTER_MIDNIGHT;
    expect(today()).toBe(AFTER_MIDNIGHT);
    now = AFTER_MIDNIGHT + 5 * 60 * 60_000;
    expect(today()).toBe(AFTER_MIDNIGHT);
  });
});
