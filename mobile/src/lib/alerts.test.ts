// The watches are kept on the server under an id only this phone knows: losing
// the id loses every heart. The real API client runs here over a made-up server.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const DEVICE = 'prosfores-pantou:device:v1';
const WATCHES = 'prosfores-pantou:watches:v1';
const disk = vi.hoisted(() => ({ rows: new Map<string, string>(), unreadable: false }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => {
      if (disk.unreadable) throw new Error('Cursor window allocation failed');
      return disk.rows.get(k) ?? null;
    },
    setItem: async (k: string, v: string) => void disk.rows.set(k, v),
    removeItem: async (k: string) => void disk.rows.delete(k),
  },
}));
const phone = vi.hoisted(() => ({ status: 'granted', token: async () => ({ data: 'ExponentPushToken[abc]' }) as { data: string } }));
vi.mock('expo-constants', () => ({ default: { expoConfig: null } }));
vi.mock('expo-device', () => ({ isDevice: true }));
vi.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3 },
  setNotificationChannelAsync: async () => null,
  getPermissionsAsync: async () => ({ status: phone.status }),
  requestPermissionsAsync: async () => ({ status: phone.status }),
  getExpoPushTokenAsync: () => phone.token(),
}));

type Call = { method: string; path: string; body: unknown };
let calls: Call[] = [];
let answer: (c: Call) => Response | Promise<Response>;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const html = (status: number) => new Response('<!DOCTYPE html><h1>404</h1>', { status });
const watch = (id: string, chains: string[] = []) => ({ id, chain: 'ab', code: id, name: id, onOffer: true, onDrop: true, targetPrice: null, startPrice: 2, chains, now: null, createdAt: '2026-12-01T00:00:00Z' });
const req = { chain: 'ab', code: 'x', onOffer: true, onDrop: true, targetPrice: null };
const sent = (method: string, end: string) => calls.filter((c) => c.method === method && c.path.endsWith(end));

// The store loads once per app start: a fresh module is a fresh start.
async function start() {
  vi.resetModules();
  const m = await import('./alerts');
  await vi.advanceTimersByTimeAsync(2000);
  return m;
}
const settle = async <T>(p: Promise<T>) => {
  const done = p.then((v) => ({ v, failed: false }), () => ({ v: undefined, failed: true }));
  await vi.advanceTimersByTimeAsync(30_000);
  return done;
};

beforeEach(() => {
  vi.useFakeTimers();
  disk.rows.clear();
  disk.unreadable = false;
  phone.status = 'granted';
  phone.token = async () => ({ data: 'ExponentPushToken[abc]' });
  calls = [];
  answer = () => json({ watches: [] });
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const c = { method: init?.method ?? 'GET', path: url.replace(/^.*\/api\/v1/, ''), body: init?.body ? JSON.parse(String(init.body)) : null };
    calls.push(c);
    return answer(c);
  });
  return () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  };
});

describe('the phone id', () => {
  it('is not replaced when storage cannot be read for a moment', async () => {
    disk.rows.set(DEVICE, 'old');
    disk.unreadable = true;
    answer = () => json({ deviceId: 'new' });
    const m = await start();
    expect((await settle(m.saveWatch(req))).failed).toBe(true); // the heart says «Δεν αποθηκεύτηκε»
    expect(sent('POST', '/devices')).toHaveLength(0);
    disk.unreadable = false;
    answer = () => json({ watch: watch('x') });
    expect((await settle(m.saveWatch(req))).failed).toBe(false);
    expect(calls.at(-1)?.path).toBe('/devices/old/watches');
  });

  it('is replaced when the server says it does not know it, and the heart still works', async () => {
    disk.rows.set(DEVICE, 'gone');
    answer = (c) => c.path === '/devices' ? json({ deviceId: 'new' })
      : c.path.includes('gone') ? json({ error: 'unknown device' }, 404) : json({ watch: watch('x') });
    const m = await start();
    expect((await settle(m.saveWatch(req))).failed).toBe(false);
    expect(disk.rows.get(DEVICE)).toBe('new');
  });

  it('is kept when the item is unknown or the page is missing', async () => {
    disk.rows.set(DEVICE, 'old');
    const m = await start();
    for (const res of [() => json({ error: 'unknown item' }, 404), () => html(404), () => html(500)]) {
      answer = res;
      expect((await settle(m.saveWatch(req))).failed).toBe(true);
    }
    expect(sent('POST', '/devices')).toHaveLength(0);
    expect(disk.rows.get(DEVICE)).toBe('old');
  });
});

describe('the list of watches', () => {
  const saved = () => (JSON.parse(disk.rows.get(WATCHES) ?? '[]') as { id: string }[]).map((w) => w.id);
  beforeEach(() => {
    disk.rows.set(DEVICE, 'd1');
    disk.rows.set(WATCHES, JSON.stringify([watch('coffee')]));
  });

  it('is asked for once, however many hearts are on the screen', async () => {
    disk.rows.set(DEVICE, 'phone-1');
    const m = await start();
    await settle(Promise.all(Array.from({ length: 36 }, () => m.loadWatches())));
    expect(sent('GET', '/watches')).toHaveLength(1);
    await settle(m.loadWatches());
    expect(sent('GET', '/watches')).toHaveLength(2);
  });

  it('survives a 404 page that is not the server speaking', async () => {
    answer = () => html(404);
    const m = await start();
    expect((await settle(m.refreshWatches())).failed).toBe(true);
    expect(saved()).toEqual(['coffee']);
  });

  it('keeps a heart tapped while an older answer was on its way', async () => {
    let release = () => {};
    const onServer = [watch('coffee')];
    answer = (c) => {
      if (c.method === 'POST') {
        onServer.push(watch('milk'));
        return json({ watch: watch('milk') });
      }
      if (sent('GET', '/watches').length > 1) return json({ watches: onServer });
      return new Promise((r) => { release = () => r(json({ watches: [watch('coffee')] })); });
    };
    const m = await start();
    const refreshing = m.refreshWatches();
    await vi.advanceTimersByTimeAsync(10);
    await m.saveWatch(req);
    release();
    await settle(refreshing);
    expect(saved().sort()).toEqual(['coffee', 'milk']);
  });

  it('counts a watch the server no longer has as removed', async () => {
    answer = (c) => (c.method === 'DELETE' ? json({ error: 'unknown watch' }, 404) : json({ watches: [watch('coffee')] }));
    const m = await start();
    await settle(m.refreshWatches());
    expect((await settle(m.removeWatch('coffee'))).failed).toBe(false);
    expect(saved()).toEqual([]);
  });
});

describe('the push token', () => {
  const patches = () => calls.filter((c) => c.method === 'PATCH').length;
  beforeEach(() => {
    disk.rows.set(DEVICE, 'd1');
    answer = (c) => (c.method === 'PATCH' ? json({ ok: true }) : json({ watches: [watch('coffee')] }));
  });

  it('reaches the server when notifications were allowed later, in the phone settings', async () => {
    phone.status = 'denied';
    const m = await start();
    await settle(m.refreshWatches());
    expect(patches()).toBe(0);
    phone.status = 'granted';
    await settle(m.refreshWatches());
    expect(patches()).toBe(1);
    await settle(m.refreshWatches());
    expect(patches()).toBe(1); // once is enough for a week
  });

  it('is never sent by a phone that watches nothing', async () => {
    disk.rows.clear();
    const m = await start();
    await settle(m.refreshWatches());
    expect(calls).toEqual([]);
  });

  it('does not keep the heart waiting for ever', async () => {
    phone.token = () => new Promise(() => {});
    const m = await start();
    expect(await settle(m.enableNotifications())).toEqual({ v: 'unavailable', failed: false });
  });
});
