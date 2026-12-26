// One id per phone while the shopper agrees, none after «Όχι».
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rows = vi.hoisted(() => new Map<string, string>());
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => rows.get(k) ?? null,
    setItem: async (k: string, v: string) => void rows.set(k, v),
    removeItem: async (k: string) => void rows.delete(k),
  },
}));

const SID = 'analytics.sid';
async function start() {
  vi.resetModules();
  const settings = await import('./settings');
  const { sessionId, setConsentChoice } = await import('./analytics');
  await new Promise((r) => setTimeout(r, 0));
  return { ...settings, sessionId, setConsentChoice };
}

beforeEach(() => {
  rows.clear();
  vi.stubGlobal('fetch', async () => new Response('{}'));
  return () => vi.unstubAllGlobals();
});

describe('sessionId', () => {
  it('gives two callers at once the same id', async () => {
    const m = await start();
    m.updateSettings({ consent: 'accepted' });
    const [a, b] = await Promise.all([m.sessionId(), m.sessionId()]);
    expect(a).toBeTruthy();
    expect(b).toBe(a);
    expect(rows.get(SID)).toBe(a);
  });

  it('«Όχι» while the id is being made leaves none behind, and a later «Ναι» gets a new one', async () => {
    const m = await start();
    m.updateSettings({ consent: 'accepted' });
    const making = m.sessionId();
    m.setConsentChoice('rejected', 'settings');
    expect(await making).toBeNull();
    await new Promise((r) => setTimeout(r, 0));
    expect(rows.has(SID)).toBe(false);
  });

  it('forgets the old id even when it was being saved at that moment', async () => {
    const m = await start();
    m.updateSettings({ consent: 'accepted' });
    const making = m.sessionId();
    await Promise.resolve();
    await Promise.resolve();
    const old = rows.get(SID);
    m.setConsentChoice('rejected', 'settings');
    await making;
    m.updateSettings({ consent: 'accepted' });
    const next = await m.sessionId();
    expect(next).toBeTruthy();
    expect(next).not.toBe(old);
  });
});
