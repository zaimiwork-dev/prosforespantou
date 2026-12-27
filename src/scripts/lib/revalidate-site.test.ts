import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const AT = '2026-12-22T10:00:00.000Z';
const calls: { path: string; body?: string }[] = [];
let answers: (string[] | number)[] = [];

const load = async () => {
  vi.resetModules();
  vi.stubEnv('CRON_SECRET', 'x');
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
    expect(calls.map((c) => c.path)).toEqual(['/api/revalidate', '/api/warm-lists', '/api/warm-lists', '/api/warm-lists', '/']);
    expect(JSON.parse(calls[1].body!)).toEqual({ since: Date.parse(AT) });
  });

  it('gives up after six rounds and never fails the import', async () => {
    answers = [['feed-pools']];
    expect(await run()).toBe(true);
    expect(calls.filter((c) => c.path === '/api/warm-lists')).toHaveLength(6);
    calls.length = 0;
    answers = [401];
    expect(await run()).toBe(true);
    expect(calls.map((c) => c.path)).toEqual(['/api/revalidate', '/api/warm-lists']);
  });

  it('asks again when the site ran out of time, three times at most', async () => {
    answers = [504, ['feed-pools'], []];
    expect(await run()).toBe(true);
    expect(calls.map((c) => c.path)).toEqual(['/api/revalidate', '/api/warm-lists', '/api/warm-lists', '/api/warm-lists', '/']);
    calls.length = 0;
    answers = [504];
    expect(await run()).toBe(true);
    expect(calls.map((c) => c.path)).toEqual(['/api/revalidate', '/api/warm-lists', '/api/warm-lists', '/api/warm-lists']);
  });

  it('at night in Athens it only marks the lists', async () => {
    vi.setSystemTime(new Date('2026-12-22T00:30:00Z'));
    answers = [[]];
    expect(await run()).toBe(true);
    expect(calls.map((c) => c.path)).toEqual(['/api/revalidate']);
  });
});
