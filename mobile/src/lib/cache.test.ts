import { afterEach, describe, expect, it, vi } from 'vitest';
import { RETRY_DELAY_MS, fetchKey, formatUpdatedAt, getState, isFresh, isRetryable, parseEntry, pickEvictions, resetCacheForTests } from './cache';

describe('isFresh', () => {
  it('is fresh inside the ttl and stale after', () => {
    expect(isFresh({ fetchedAt: 1000 }, 500, 1400)).toBe(true);
    expect(isFresh({ fetchedAt: 1000 }, 500, 1500)).toBe(false);
  });
  it('treats a missing entry or a clock that went backwards as not fresh', () => {
    expect(isFresh(undefined, 500, 1000)).toBe(false);
    expect(isFresh({ fetchedAt: 2000 }, 500, 1000)).toBe(false);
  });
});

describe('pickEvictions', () => {
  const rows = [
    { key: 'a', fetchedAt: 10 },
    { key: 'b', fetchedAt: 50 },
    { key: 'c', fetchedAt: 30 },
    { key: 'd', fetchedAt: 40 },
  ];
  it('drops nothing at or under the cap', () => {
    expect(pickEvictions(rows, 4)).toEqual([]);
  });
  it('drops the oldest first', () => {
    expect(pickEvictions(rows, 2)).toEqual(['c', 'a']);
  });
  it('does not mutate its input', () => {
    pickEvictions(rows, 1);
    expect(rows[0].key).toBe('a');
  });
});

describe('parseEntry', () => {
  it('reads a valid entry', () => {
    expect(parseEntry('{"data":{"x":1},"fetchedAt":5}')).toEqual({ data: { x: 1 }, fetchedAt: 5 });
  });
  it('ignores corrupt or malformed entries', () => {
    for (const raw of [null, '', '{oops', '[]', '{"data":1}', '{"fetchedAt":5}', '{"data":null,"fetchedAt":5}', '{"data":1,"fetchedAt":"x"}']) {
      expect(parseEntry(raw)).toBeNull();
    }
  });
});

describe('formatUpdatedAt', () => {
  it('shows the time today and the date for older', () => {
    const now = new Date(2026, 10, 11, 15, 0).getTime();
    expect(formatUpdatedAt(new Date(2026, 10, 11, 10, 32).getTime(), now)).toBe('10:32');
    expect(formatUpdatedAt(new Date(2026, 10, 5, 10, 32).getTime(), now)).not.toMatch(/:/);
  });
});

// Persona round 8: Home failed on the first open while the server was starting.
describe('fetchKey: one retry when a slow server leaves the screen empty', () => {
  afterEach(() => {
    vi.useRealTimers();
    resetCacheForTests();
  });
  const err = (status?: number) => Object.assign(new Error('x'), status === undefined ? {} : { status });
  const settle = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };

  it('retries a timeout or a server error once, then shows the answer', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn().mockRejectedValueOnce(err(0)).mockResolvedValueOnce({ ok: 1 });
    fetchKey('k1', fetcher);
    await settle();
    expect(getState('k1').error).toBe(false);
    await vi.advanceTimersByTimeAsync(RETRY_DELAY_MS);
    await settle();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(getState('k1').entry?.data).toEqual({ ok: 1 });
    expect(getState('k1').error).toBe(false);
  });

  it('gives up after the second failure', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn().mockRejectedValue(err(503));
    fetchKey('k2', fetcher);
    await settle();
    await vi.advanceTimersByTimeAsync(RETRY_DELAY_MS);
    await settle();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(getState('k2').error).toBe(true);
  });

  it('does not retry no-signal errors or a 4xx', async () => {
    expect(isRetryable(err())).toBe(false);
    expect(isRetryable(err(404))).toBe(false);
    expect(isRetryable(err(0))).toBe(true);
    expect(isRetryable(err(500))).toBe(true);
    const fetcher = vi.fn().mockRejectedValue(new TypeError('Network request failed'));
    fetchKey('k3', fetcher);
    await settle();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(getState('k3').error).toBe(true);
  });

  it('keeps a copy of a good answer under copyTo', async () => {
    fetchKey('feed:ab', vi.fn().mockResolvedValue({ sections: [1] }), { copyTo: 'feed:last' });
    await settle();
    expect(getState('feed:last').entry?.data).toEqual({ sections: [1] });
  });
});
