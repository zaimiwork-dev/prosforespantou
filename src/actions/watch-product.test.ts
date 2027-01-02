import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ find: vi.fn(), create: vi.fn(), write: vi.fn(), item: vi.fn(), mail: vi.fn(), room: vi.fn(), day: vi.fn(), save: vi.fn(), jar: new Map<string, string>() }));
vi.mock('@/lib/prisma', () => ({ default: {
  subscriber: { findUnique: h.find, create: h.create, update: h.write, updateMany: h.write, upsert: h.write },
  productWatch: { create: h.write, upsert: h.write },
} }));
vi.mock('@/lib/list-prices', () => ({ loadItemPrices: h.item }));
vi.mock('@/lib/email', () => ({ sendWatchConfirmEmail: h.mail }));
vi.mock('@/lib/form-mail', () => ({ formMailRoom: h.room, NO_MORE_MAIL: 'no more' }));
vi.mock('@/lib/day-room', () => ({ dayRoom: h.day }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: () => true }));
vi.mock('@/lib/product-watches', () => ({ saveWatch: h.save }));
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (k: string) => (h.jar.has(k) ? { value: h.jar.get(k) } : undefined),
    has: (k: string) => h.jar.has(k),
    delete: (k: string) => h.jar.delete(k),
  }),
}));
vi.mock('@sentry/nextjs', () => ({
  withServerActionInstrumentation: (_n: string, _o: unknown, run: () => unknown) => run(),
  captureException: vi.fn(),
}));

import { forgetAlertEmail, watchProductByEmail } from './watch-product';

const ASK = { email: 'A@b.gr', chain: 'ab', code: '1', onOffer: true, onDrop: false, targetPrice: null };
const person = { id: 'p', email: 'a@b.gr', confirmToken: 'c', unsubToken: 'u', newsletter: true };
const KNOWN = {
  confirmed: { ...person, confirmedAt: new Date(), unsubscribedAt: null },
  waiting: { ...person, confirmedAt: null, unsubscribedAt: null },
  left: { ...person, confirmedAt: new Date(), unsubscribedAt: new Date() },
};

beforeEach(() => {
  vi.resetAllMocks();
  h.jar.clear();
  h.item.mockResolvedValue({ 'ab#1': { name: 'Γάλα 1L' } });
  h.mail.mockResolvedValue({ ok: true });
  h.room.mockResolvedValue(true);
  h.day.mockResolvedValue(true);
  h.create.mockResolvedValue(person);
});

describe('watchProductByEmail', () => {
  it('answers the same for every address and saves nothing before the click', async () => {
    for (const known of [null, ...Object.values(KNOWN)]) {
      h.find.mockResolvedValue(known);
      expect(await watchProductByEmail(ASK)).toEqual({ success: true });
    }
    expect(h.write).not.toHaveBeenCalled();
    expect(h.create).toHaveBeenCalledTimes(1);
    expect(h.mail).toHaveBeenCalledTimes(4);
    expect(h.mail.mock.calls[1][0]).toEqual({
      to: 'a@b.gr', confirmToken: 'c', unsubToken: 'u', productName: 'Γάλα 1L',
      watch: { chain: 'ab', code: '1', onOffer: true, onDrop: false, targetPrice: null },
    });
  });

  it('sends nothing once the forms have used their share, and says the same to everybody', async () => {
    h.room.mockResolvedValue(false);
    for (const known of [null, KNOWN.confirmed]) {
      h.find.mockResolvedValue(known);
      expect(await watchProductByEmail(ASK)).toEqual({ success: false, error: 'no more' });
    }
    expect(h.create).not.toHaveBeenCalled();
    expect(h.mail).not.toHaveBeenCalled();
  });

  it('spends no email on an unknown product, or when nothing is chosen', async () => {
    h.item.mockResolvedValue({});
    expect((await watchProductByEmail(ASK)).success).toBe(false);
    expect((await watchProductByEmail({ ...ASK, onOffer: false })).success).toBe(false);
    expect(h.room).not.toHaveBeenCalled();
  });

  it('does not say «we sent it» when the email did not leave', async () => {
    h.find.mockResolvedValue(KNOWN.confirmed);
    h.mail.mockResolvedValue({ ok: false });
    expect((await watchProductByEmail(ASK)).success).toBe(false);
  });
});

describe('a browser that remembers the address', () => {
  const TOKEN = '3f0c1f6e-8a4e-4f0e-9d53-1c1f8a5f2b11';
  const { email: _typed, ...TAP } = ASK;
  const remember = () => { h.jar.set('pp-alerts', TOKEN).set('pp-alerts-to', 'a…@b.gr'); };

  it('saves the alert at once, for the person of the cookie, and sends no email', async () => {
    remember();
    h.find.mockResolvedValue(KNOWN.confirmed);
    h.save.mockResolvedValue({ ok: true });
    expect(await watchProductByEmail(TAP)).toEqual({ success: true, saved: true });
    expect(h.find.mock.calls[0][0].where).toEqual({ confirmToken: TOKEN });
    expect(h.save.mock.calls[0].slice(1)).toEqual([{ subscriberId: 'p' }, { chain: 'ab', code: '1', onOffer: true, onDrop: false, targetPrice: null }]);
    expect(h.mail).not.toHaveBeenCalled();
    h.save.mockResolvedValue({ ok: false, error: 'too many watches' });
    expect(await watchProductByEmail(TAP)).toMatchObject({ success: false, error: expect.stringContaining('όριο') });
  });

  it('a typed address is never taken on trust, also in a browser that remembers somebody', async () => {
    remember();
    h.find.mockResolvedValue(KNOWN.confirmed);
    expect(await watchProductByEmail(ASK)).toEqual({ success: true });
    expect(h.save).not.toHaveBeenCalled();
    expect(h.mail).toHaveBeenCalledTimes(1);
  });

  it('asks for the address again, and forgets, when the cookie proves nothing', async () => {
    for (const [token, person] of [[TOKEN, null], [TOKEN, KNOWN.left], [TOKEN, KNOWN.waiting], ['made-up', KNOWN.confirmed], ['', KNOWN.confirmed]] as const) {
      h.jar.set('pp-alerts', token).set('pp-alerts-to', 'a…@b.gr');
      h.find.mockResolvedValue(person);
      expect(await watchProductByEmail(TAP)).toMatchObject({ success: false, askEmail: true });
      expect(h.jar.size).toBe(0);
    }
    expect(await watchProductByEmail(TAP)).toMatchObject({ success: false, askEmail: true });
    expect(h.save).not.toHaveBeenCalled();
  });

  it('«Άλλο email» forgets', async () => {
    remember();
    expect(await forgetAlertEmail()).toEqual({ success: true });
    expect(h.jar.size).toBe(0);
  });
});
