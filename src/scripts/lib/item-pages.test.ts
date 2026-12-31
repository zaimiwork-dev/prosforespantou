import { beforeEach, describe, expect, it, vi } from 'vitest';
import { itemPages } from './item-pages.mjs';

// The storage in memory: one file per store.
const storage = (file: Record<string, string> | null, fail = '') => {
  const s = { file, saves: 0,
    download: async () => { if (fail) throw new Error(fail); if (!s.file) throw new Error('R2 download HTTP 404'); return { bytes: Buffer.from(JSON.stringify(s.file)) }; },
    upload: async (_key: string, bytes: Buffer) => { s.saves++; s.file = JSON.parse(bytes.toString()); } };
  return s;
};
type Store = NonNullable<Parameters<typeof itemPages>[2]>['storage'];
const run = (s: unknown, pages: [string, string | null][], dryRun = false) => itemPages('mymarket', pages, { storage: s as Store, dryRun });

describe('where each item has its page', () => {
  beforeEach(() => { vi.stubEnv('ITEM_PAGES_DIR', ''); });

  it('is remembered after the item left the lists', async () => {
    const s = storage(null);
    await run(s, [['1', '/a'], ['2', '/b'], ['3', null]]);
    expect(s.file).toEqual({ 1: '/a', 2: '/b' });
    const next = await run(s, [['2', '/b-new']]);
    expect([next.addressOf('1'), next.addressOf('2'), next.addressOf('3'), next.warnings]).toEqual(['/a', '/b-new', null, []]);
    expect(s.saves).toBe(2);
    await run(s, [['2', '/b-new']]);
    expect(s.saves).toBe(2); // nothing new, nothing written
  });

  it('what could not be read is never written over', async () => {
    const s = storage({ 1: '/a' }, 'R2 download HTTP 503');
    const r = await run(s, [['2', '/b']]);
    expect([r.addressOf('2'), r.addressOf('1'), r.warnings.length, s.saves]).toEqual(['/b', null, 1, 0]);
  });

  it('a dry run and a run without the keys write nothing', async () => {
    const s = storage({ 1: '/a' });
    expect((await run(s, [['2', '/b']], true)).addressOf('2')).toBe('/b');
    expect(s.saves).toBe(0);
    const none = await run(null, [['2', '/b']]);
    expect([none.addressOf('2'), none.warnings.length]).toEqual(['/b', 1]);
  });
});
