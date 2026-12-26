// The shopping list lives only on the phone: nothing here may lose it.
// vi.mock calls are hoisted by vitest; the imports below them are intentional.
/* eslint-disable import/first */
import { beforeEach, describe, expect, it, vi } from 'vitest';

// A phone's storage with the two ways it fails: a read refused for a moment
// (low memory: «Cursor window allocation failed») and a full disk.
const disk = vi.hoisted(() => ({ rows: new Map<string, string>(), failReads: 0, maxChars: Infinity }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => {
      if (disk.failReads > 0) {
        disk.failReads -= 1;
        throw new Error('Cursor window allocation failed');
      }
      return disk.rows.get(k) ?? null;
    },
    setItem: async (k: string, v: string) => {
      const others = [...disk.rows].reduce((n, [key, val]) => n + (key === k ? 0 : val.length), 0);
      if (others + v.length > disk.maxChars) throw new Error('database or disk is full');
      disk.rows.set(k, v);
    },
    removeItem: async (k: string) => void disk.rows.delete(k),
    getAllKeys: async () => [...disk.rows.keys()],
    multiRemove: async (keys: string[]) => keys.forEach((k) => disk.rows.delete(k)),
  },
}));

import { createPersistedStore } from './persisted-store';

const KEY = 'list';
const EMPTY: string[] = [];
const open = () => createPersistedStore<string[]>(KEY, EMPTY, (raw) => (Array.isArray(raw) ? raw : []));
const saved = () => JSON.parse(disk.rows.get(KEY) ?? 'null');
const add = (x: string) => (list: string[]) => [...list, x];

beforeEach(() => {
  disk.rows.clear();
  disk.failReads = 0;
  disk.maxChars = Infinity;
});

describe('createPersistedStore', () => {
  it('keeps both of two quick changes', async () => {
    const s = open();
    await Promise.all([s.update(add('γάλα')), s.update(add('ψωμί'))]);
    expect(saved()).toEqual(['γάλα', 'ψωμί']);
  });

  it('a read that failed for a moment does not empty the list', async () => {
    disk.rows.set(KEY, '["γάλα","ψωμί"]');
    disk.failReads = 1;
    const s = open();
    await s.update(add('αυγά'));
    expect(s.get()).toEqual(['γάλα', 'ψωμί', 'αυγά']);
    expect(saved()).toEqual(['γάλα', 'ψωμί', 'αυγά']);
  });

  it('never writes over a list it could not read, and adds to it once it can', async () => {
    disk.rows.set(KEY, '["γάλα","ψωμί"]');
    disk.failReads = Infinity;
    const s = open();
    await s.update(add('αυγά'));
    expect(s.isLoaded()).toBe(true); // the screen is not left waiting
    expect(s.get()).toEqual(['αυγά']);
    expect(saved()).toEqual(['γάλα', 'ψωμί']);
    disk.failReads = 0;
    await s.update(add('καφές'));
    expect(s.get()).toEqual(['γάλα', 'ψωμί', 'αυγά', 'καφές']);
    expect(saved()).toEqual(['γάλα', 'ψωμί', 'αυγά', 'καφές']);
  }, 10_000);

  it('a full storage gives up the offline copies, not the list', async () => {
    disk.rows.set('cache:v1:feed:last', 'x'.repeat(500));
    disk.maxChars = 510;
    const s = open();
    await s.update(add('γάλα και ψωμί'));
    expect(saved()).toEqual(['γάλα και ψωμί']);
    expect(disk.rows.has('cache:v1:feed:last')).toBe(false);
  });

  it('starts empty on a corrupt entry and can save again', async () => {
    disk.rows.set(KEY, '{oops');
    const s = open();
    await s.update(add('γάλα'));
    expect(saved()).toEqual(['γάλα']);
  });
});
