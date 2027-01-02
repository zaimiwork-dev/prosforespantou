import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const AT = '2026-12-22T10:00:00.000Z';
const save = vi.hoisted(() => vi.fn());
vi.mock('./offer-files.mjs', () => ({ saveOfferFiles: save }));
vi.mock('./r2-storage.mjs', () => ({ makeR2Backend: () => ({}) }));
vi.mock('../../lib/prisma.ts', () => ({ default: {} }));
const calls: { path: string; body?: string }[] = [];
let answers: (string[] | number)[] = [];

const load = async () => {
  vi.resetModules();
  vi.stubEnv('CRON_SECRET', 'x');
  vi.stubEnv('DATABASE_URL', 'x');
  vi.stubEnv('SITE_URL', 'https://site.test');
  return (await import('./revalidate-site.mjs')).revalidateSite as (label?: string) => Promise<boolean>;
};
const run = async () => {
  const revalidateSite = await load();
  const done = revalidateSite('test');
  await vi.advanceTimersByTimeAsync(60_000);
  return done;
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(AT) });
  vi.spyOn(console, 'log').mockImplementation(() => {});
  calls.length = 0;
  save.mockReset().mockImplementation(async () => { calls.push({ path: 'files' }); return { written: ['ab'], read: 1 }; });
  vi.stubGlobal('fetch', async (url: string, init?: { body?: string }) => {
    const path = url.replace('https://site.test', '');
    calls.push({ path, body: init?.body });
    if (path === '/api/revalidate') return Response.json({ ok: true, at: AT });
    if (path === '/api/warm-lists') {
      const a = answers.length > 1 ? answers.shift()! : answers[0];
      return typeof a === 'number' ? new Response('', { status: a }) : Response.json({ ok: true, old: a });
    }
    return new Response('<html>');
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('revalidateSite', () => {
  it('asks until no list is older than the refresh, then opens the home page', async () => {
    answers = [['feed-pools', 'deal-counts'], ['feed-pools'], []];
    expect(await run()).toBe(true);
    expect(calls.map((c) => c.path)).toEqual(['files', '/api/revalidate', '/api/warm-lists', '/api/warm-lists', '/api/warm-lists', '/']);
    expect(JSON.parse(calls[2].body!)).toEqual({ since: Date.parse(AT) });
  });

  it('gives up after six rounds and never fails the import', async () => {
    answers = [['feed-pools']];
    expect(await run()).toBe(true);
    expect(calls.filter((c) => c.path === '/api/warm-lists')).toHaveLength(6);
    calls.length = 0;
    answers = [401];
    expect(await run()).toBe(true);
    expect(calls.map((c) => c.path)).toEqual(['files', '/api/revalidate', '/api/warm-lists']);
  });

  it('asks again when the site ran out of time, three times at most', async () => {
    answers = [504, ['feed-pools'], []];
    expect(await run()).toBe(true);
    expect(calls.map((c) => c.path)).toEqual(['files', '/api/revalidate', '/api/warm-lists', '/api/warm-lists', '/api/warm-lists', '/']);
    calls.length = 0;
    answers = [504];
    expect(await run()).toBe(true);
    expect(calls.map((c) => c.path)).toEqual(['files', '/api/revalidate', '/api/warm-lists', '/api/warm-lists', '/api/warm-lists']);
  });

  it('at night in Athens it writes the files and only marks the lists', async () => {
    vi.setSystemTime(new Date('2026-12-22T00:30:00Z'));
    answers = [[]];
    expect(await run()).toBe(true);
    expect(calls.map((c) => c.path)).toEqual(['files', '/api/revalidate']);
  });

  it('the site hears about the prices also when the files fail or take too long', async () => {
    answers = [[]];
    save.mockRejectedValue(new Error('storage down'));
    expect(await run()).toBe(true);
    expect(calls.map((c) => c.path)).toEqual(['/api/revalidate', '/api/warm-lists', '/']);
    calls.length = 0;
    save.mockReturnValue(new Promise(() => {}));
    const revalidateSite = await load();
    const done = revalidateSite('test');
    await vi.advanceTimersByTimeAsync(150_000);
    expect(await done).toBe(true);
    expect(calls.map((c) => c.path)).toEqual(['/api/revalidate', '/api/warm-lists', '/']);
  });
});
