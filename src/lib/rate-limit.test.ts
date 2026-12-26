import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkRateLimit, rateLimitKeys } from './rate-limit';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('checkRateLimit', () => {
  it('counts per key and starts again when the window has ended', () => {
    expect([1, 2, 3].map(() => checkRateLimit('a', 2, 60_000))).toEqual([true, true, false]);
    expect(checkRateLimit('b', 2, 60_000)).toBe(true);
    vi.advanceTimersByTime(60_001);
    expect(checkRateLimit('a', 2, 60_000)).toBe(true);
  });

  it('forgets addresses whose window has ended and keeps the ones still counting', () => {
    for (let i = 0; i < 6_000; i++) checkRateLimit(`old:${i}`, 5, 60_000);
    vi.advanceTimersByTime(30_000);
    expect([checkRateLimit('late', 1, 60_000), checkRateLimit('late', 1, 60_000)]).toEqual([true, false]);
    vi.advanceTimersByTime(31_000);
    expect(checkRateLimit('late', 1, 60_000)).toBe(false);
    expect(rateLimitKeys()).toBeLessThan(10);
  });
});
