import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ captureMessage: vi.fn(), tellOwner: vi.fn(async () => ({})), fetch: vi.fn() }));
vi.mock('@sentry/nextjs', () => ({ captureMessage: h.captureMessage, captureException: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ default: { scraperState: { upsert: vi.fn(), findUnique: vi.fn(async () => null) } } }));
vi.mock('@/lib/tell-owner', () => ({ tellOwner: h.tellOwner }));

import { GET } from './route';

const get = (slot: string, key: string) => GET(
  new Request(`https://site.test/api/cron/dispatch/${slot}`, { headers: { authorization: `Bearer ${key}` } }),
  { params: Promise.resolve({ slot }) },
);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', h.fetch);
  vi.stubEnv('CRON_SECRET', 'secret');
  vi.stubEnv('GITHUB_DISPATCH_TOKEN', 'token');
  h.fetch.mockImplementation(async () => new Response(null, { status: 204 }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('GET /api/cron/dispatch/[slot]', () => {
  it('starts the jobs of the slot for the caller with the key', async () => {
    expect((await get('h08', 'wrong')).status).toBe(401);
    expect(h.fetch).not.toHaveBeenCalled();
    const res = await get('h08', 'secret');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ slot: 'h08', results: [{ job: '0 8 * * *', status: 204 }, { job: '30 8 * * *', status: 204 }] });
  });

  it('is closed, not open, where CRON_SECRET is not set', async () => {
    vi.stubEnv('CRON_SECRET', undefined);
    expect((await get('h08', 'undefined')).status).toBe(401);
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it('starts the other stores while one start is refused', async () => {
    h.fetch.mockImplementation(async (_url: string, init: RequestInit) => new Response(null, { status: String(init.body).includes('30 2 * * *') ? 403 : 204 }));
    const res = await get('h02', 'secret');
    expect(res.status).toBe(502);
    expect((await res.json()).results.map((r: { status: number }) => r.status)).toEqual([204, 403, 204]);
    expect(h.captureMessage).toHaveBeenCalledWith('job dispatch h02: 1 of 3 failed', expect.anything());
  });
});
