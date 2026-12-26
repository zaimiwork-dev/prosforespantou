import { beforeEach, describe, expect, it, vi } from 'vitest';
import { migrateChains } from './settings';

const disk = vi.hoisted(() => ({ rows: new Map<string, string>(), failReads: 0 }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => {
      if (disk.failReads > 0) {
        disk.failReads -= 1;
        throw new Error('Cursor window allocation failed');
      }
      return disk.rows.get(k) ?? null;
    },
    setItem: async (k: string, v: string) => void disk.rows.set(k, v),
  },
}));

describe('migrateChains', () => {
  it('moves a shopper from Κρητικός to Μασούτης, keeping order and dropping duplicates', () => {
    expect(migrateChains(['lidl', 'kritikos'])).toEqual(['lidl', 'masoutis']);
    expect(migrateChains(['kritikos', 'masoutis', 'ab'])).toEqual(['masoutis', 'ab']);
    expect(migrateChains(['ab'])).toEqual(['ab']);
  });
});

describe('reading the saved settings', () => {
  const KEY = 'settings.v1';
  const mine = { textSize: 'large', myChains: ['ab', 'lidl'], onboarded: true, consent: 'rejected', firstSeenAt: 5 };
  const saved = () => JSON.parse(disk.rows.get(KEY) ?? 'null');
  // The store loads once per app start: a fresh module is a fresh start.
  const start = async () => {
    vi.resetModules();
    const m = await import('./settings');
    await vi.advanceTimersByTimeAsync(5000);
    return m;
  };
  beforeEach(() => {
    vi.useFakeTimers();
    disk.rows.clear();
    disk.failReads = 0;
    return () => vi.useRealTimers();
  });

  it('remembers when the app was first opened', async () => {
    const m = await start();
    expect(m.settingsLoaded()).toBe(true);
    expect(saved().firstSeenAt).toBe(m.getSettings().firstSeenAt);
  });

  it('a read that failed for a moment changes nothing', async () => {
    disk.rows.set(KEY, JSON.stringify(mine));
    disk.failReads = 1;
    const m = await start();
    expect(m.getSettings()).toMatchObject(mine);
    expect(saved()).toEqual(mine);
  });

  it('never writes the defaults over settings it could not read', async () => {
    disk.rows.set(KEY, JSON.stringify(mine));
    disk.failReads = Infinity;
    const m = await start();
    expect(m.settingsLoaded()).toBe(false); // lib/alerts must not take «no stores» for the shopper's choice
    expect(saved()).toEqual(mine);
    m.updateSettings({ appearance: 'dark' });
    expect(m.getSettings().appearance).toBe('dark'); // at once, as before
    await vi.advanceTimersByTimeAsync(5000);
    expect(saved()).toEqual(mine);
    disk.failReads = 0;
    m.updateSettings({ browseView: 'list' });
    await vi.advanceTimersByTimeAsync(5000);
    expect(m.settingsLoaded()).toBe(true);
    expect(saved()).toMatchObject({ ...mine, appearance: 'dark', browseView: 'list' });
  });
});
