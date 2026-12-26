import { afterEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => { process.env.PACE_MS = '0'; process.env.JITTER_MS = '0'; });
const { fetchRows, offersToday } = await import('./masoutis-catalog.mjs');

const CRED = { uid: 'u', usl: 's', key: 'k' };
const rows = (n: number, total: number, from = 1) => Array.from({ length: n }, (_, i) => ({ Itemcode: from + i, PassKey: total }));
// What the shop answers: { '<list>': [page 1, page 2, …] }.
const shop = (lists: Record<string, unknown[]>) => vi.stubGlobal('fetch', async (_url: string, init?: { body?: string }) => {
  const { Itemcode, IfWeight } = JSON.parse(init?.body ?? '{}');
  return Response.json(lists[Itemcode]?.[Number(IfWeight) - 1] ?? null);
});
afterEach(() => vi.unstubAllGlobals());

describe('Μασούτης, all the shelves', () => {
  it('nothing after a last page of 50 is the end; an answer that is no list is a failure', async () => {
    shop({ '544,1': [rows(50, 50)], '544,2': [{ Message: 'error' }] });
    expect(await fetchRows(CRED, '544,1', 1, 'x')).toHaveLength(50);
    expect(await fetchRows(CRED, '544,1', 2, 'x')).toEqual([]);
    await expect(fetchRows(CRED, '544,2', 1, 'x')).rejects.toThrow('no list but {"Message":"error"}');
  });

  it('the offers of the week and of the leaflet, both read whole', async () => {
    shop({ '0,1': [rows(50, 60), rows(10, 60, 51)], '0,2': [rows(20, 20, 41)] });
    const { codes, unread } = await offersToday(CRED);
    expect([codes.size, unread]).toEqual([60, []]);
  });

  it('a short or empty list is told: its offers would pass for regular prices', async () => {
    shop({ '0,1': [rows(50, 120), rows(10, 120, 51)], '0,2': [] });
    const { unread } = await offersToday(CRED);
    expect(unread.map((u: string) => u.split(' read;')[0])).toEqual(['offer list 0,1: 60 of 120', 'offer list 0,2: 0 of 0']);
  });
});
