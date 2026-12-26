import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ revalidateTag: vi.fn() }));
vi.mock('next/cache', () => ({ revalidateTag: h.revalidateTag, unstable_cache: (f: unknown) => f }));

import { POST } from './route';

const post = (key: string) => POST(new Request('https://site.test/api/revalidate', {
  method: 'POST', headers: { authorization: `Bearer ${key}` },
}));

beforeEach(() => h.revalidateTag.mockClear());
afterEach(() => vi.unstubAllEnvs());

describe('POST /api/revalidate', () => {
  it('expires the lists for the caller with the key', async () => {
    vi.stubEnv('CRON_SECRET', 'secret');
    expect((await post('wrong')).status).toBe(401);
    expect(h.revalidateTag).not.toHaveBeenCalled();
    expect((await post('secret')).status).toBe(200);
    expect(h.revalidateTag).toHaveBeenCalledTimes(2);
  });

  it('is closed, not open, where CRON_SECRET is not set', async () => {
    vi.stubEnv('CRON_SECRET', undefined);
    expect((await post('undefined')).status).toBe(401);
    expect(h.revalidateTag).not.toHaveBeenCalled();
  });
});
