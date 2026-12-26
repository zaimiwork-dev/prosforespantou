import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ revalidateTag: vi.fn(), warmLists: vi.fn() }));
vi.mock('next/cache', () => ({ revalidateTag: h.revalidateTag, unstable_cache: (f: unknown) => f }));
vi.mock('@/lib/warm-lists', () => ({ warmLists: h.warmLists }));
vi.mock('@/lib/prisma', () => ({ default: {} }));

import { POST } from './route';

const post = (body: unknown, key = 'secret') => POST(new Request('https://site.test/api/warm-lists', {
  method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify(body),
}));

beforeEach(() => { vi.stubEnv('CRON_SECRET', 'secret'); h.revalidateTag.mockClear(); h.warmLists.mockReset(); });

describe('POST /api/warm-lists', () => {
  it('needs the key and the moment of the refresh', async () => {
    expect((await post({ since: 1 }, 'wrong')).status).toBe(401);
    expect((await post({})).status).toBe(400);
    expect(h.warmLists).not.toHaveBeenCalled();
  });

  it('lets nobody in when the server has no key', async () => {
    vi.stubEnv('CRON_SECRET', undefined);
    expect((await post({ since: 1 }, 'undefined')).status).toBe(401);
    expect(h.warmLists).not.toHaveBeenCalled();
  });

  it('marks again only a list older than the refresh: its build ended after the refresh with the old prices', async () => {
    h.warmLists.mockResolvedValue({ 'feed-pools': 1_500, 'deal-counts': 999 });
    const res = await post({ since: 1_000 });
    expect(await res.json()).toMatchObject({ ok: true, lists: 2, old: ['deal-counts'] });
    expect(h.revalidateTag.mock.calls).toEqual([['list:deal-counts', { expire: 600 }]]);
  });
});
