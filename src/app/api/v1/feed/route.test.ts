import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ warmLists: vi.fn(), later: [] as (() => Promise<void>)[] }));
vi.mock('@sentry/nextjs', () => ({ captureException: () => {} }));
vi.mock('next/cache', () => ({ unstable_cache: (f: unknown) => f }));
vi.mock('next/server', async (original) => ({ ...(await original<object>()), after: (run: () => Promise<void>) => { h.later.push(run); } }));
vi.mock('@/lib/prisma', () => ({ default: {} }));
vi.mock('@/lib/warm-lists', () => ({ warmLists: h.warmLists }));
vi.mock('@/actions/get-feed', () => ({ getFeed: async () => ({ total: 7, sections: [{ id: 'a', title: 'Α', subtitle: null, seeAll: null, rows: [] }] }) }));

import { GET } from './route';

const open = async (at: string, query = '?v=2&ping=1') => {
  vi.setSystemTime(new Date(at));
  const res = await GET(new Request(`https://example.test/api/v1/feed${query}`));
  expect(res.status).toBe(200);
  for (const run of h.later.splice(0)) await run();
};

beforeEach(() => { vi.useFakeTimers(); h.warmLists.mockReset(); });
afterEach(() => vi.useRealTimers());

describe('GET /api/v1/feed?ping=1', () => {
  it("the first call after midnight in Athens builds the new day's lists, once", async () => {
    await open('2026-12-22T21:55:00Z'); // 23:55
    expect(h.warmLists).not.toHaveBeenCalled();
    await open('2026-12-22T22:05:00Z', '?v=2'); // 00:05, a phone
    expect(h.warmLists).not.toHaveBeenCalled();
    await open('2026-12-22T22:05:00Z');
    await open('2026-12-22T22:10:00Z');
    expect(h.warmLists).toHaveBeenCalledTimes(1);
    await open('2026-12-23T10:00:00Z');
    expect(h.warmLists).toHaveBeenCalledTimes(1);
    await open('2027-07-01T21:05:00Z'); // 00:05 in summer time
    expect(h.warmLists).toHaveBeenCalledTimes(2);
  });

  it('tries again when it failed', async () => {
    h.warmLists.mockRejectedValueOnce(new Error('no connection'));
    await open('2026-12-24T22:05:00Z');
    await open('2026-12-24T22:10:00Z');
    expect(h.warmLists).toHaveBeenCalledTimes(2);
  });
});
