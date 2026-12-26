import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ fetchFeedHealth: vi.fn(async () => []) }));
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn(), captureException: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ default: {} }));
vi.mock('@/lib/pipeline-health', () => ({ fetchFeedHealth: h.fetchFeedHealth, feedAlarms: () => false }));

import { GET } from './route';

const get = (key: string) => GET(new Request('https://site.test/api/cron/pipeline-health', { headers: { authorization: `Bearer ${key}` } }));

beforeEach(() => h.fetchFeedHealth.mockClear());
afterEach(() => vi.unstubAllEnvs());

describe('GET /api/cron/pipeline-health', () => {
  it('answers the caller with the key', async () => {
    vi.stubEnv('CRON_SECRET', 'secret');
    expect((await get('wrong')).status).toBe(401);
    expect(h.fetchFeedHealth).not.toHaveBeenCalled();
    expect((await get('secret')).status).toBe(200);
  });

  it('is closed, not open, where CRON_SECRET is not set', async () => {
    vi.stubEnv('CRON_SECRET', undefined);
    expect((await get('undefined')).status).toBe(401);
    expect(h.fetchFeedHealth).not.toHaveBeenCalled();
  });
});
