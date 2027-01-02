import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ findUnique: vi.fn(), upsert: vi.fn(), updateMany: vi.fn() }));
const h = vi.hoisted(() => ({ mail: vi.fn(), already: vi.fn(), capture: vi.fn(), room: vi.fn(), mailRoom: vi.fn(), watch: vi.fn(), set: vi.fn(), gone: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ default: { subscriber: db } }));
vi.mock('@/lib/email', () => ({ sendConfirmationEmail: h.mail, sendAlreadyOnListEmail: h.already }));
vi.mock('@/lib/form-mail', () => ({ formMailRoom: h.mailRoom, NO_MORE_MAIL: 'no more' }));
vi.mock('@/lib/product-watches', () => ({ saveWatch: h.watch }));
vi.mock('next/headers', () => ({ headers: async () => new Headers(), cookies: async () => ({ set: h.set, has: () => true, delete: h.gone }) }));
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(`redirect ${to}`); } }));
vi.mock('@sentry/nextjs', () => ({
  withServerActionInstrumentation: (_n: string, _o: unknown, run: () => unknown) => run(),
  captureException: h.capture,
}));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: () => true }));
vi.mock('@/lib/day-room', () => ({ dayRoom: h.room }));

import { confirmSubscription, leaveNewsletter, subscribe, unsubscribe } from './subscribe';

const TOKEN = '3f0c1f6e-8a4e-4f0e-9d53-1c1f8a5f2b11';
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

beforeEach(() => {
  vi.resetAllMocks();
  h.mail.mockResolvedValue({ ok: true });
  h.already.mockResolvedValue({ ok: true });
  h.room.mockResolvedValue(true);
  h.mailRoom.mockResolvedValue(true);
});

describe('subscribe', () => {
  it('does not put a person who left back on the daily email before they click the link', async () => {
    const left = { email: 'a@b.gr', confirmedAt: new Date(), unsubscribedAt: new Date(), newsletter: false, confirmToken: TOKEN, unsubToken: TOKEN };
    db.findUnique.mockResolvedValue(left);
    db.upsert.mockResolvedValue({ ...left, newsletter: true });
    expect(await subscribe({ email: 'a@b.gr' })).toEqual({ success: true, emailSent: true });
    expect(db.upsert.mock.calls[0][0].update).not.toHaveProperty('unsubscribedAt');
    expect(h.mail).toHaveBeenCalledTimes(1);
  });

  it('does not tell a stranger who is on the list', async () => {
    const on = { email: 'a@b.gr', confirmedAt: new Date(), unsubscribedAt: null, newsletter: true, confirmToken: TOKEN, unsubToken: TOKEN };
    db.findUnique.mockResolvedValue(on);
    const known = await subscribe({ email: 'a@b.gr' });
    expect(h.already).toHaveBeenCalledWith('a@b.gr', TOKEN);
    expect(h.mail).not.toHaveBeenCalled();
    db.findUnique.mockResolvedValue(null);
    db.upsert.mockResolvedValue(on);
    expect(await subscribe({ email: 'a@b.gr' })).toEqual(known);
    h.mailRoom.mockResolvedValue(false);
    const full = await subscribe({ email: 'a@b.gr' });
    expect(full).toMatchObject({ success: false, rateLimited: true });
    db.findUnique.mockResolvedValue(on);
    expect(await subscribe({ email: 'a@b.gr' })).toEqual(full);
    expect(h.already).toHaveBeenCalledTimes(1);
  });

  it('writes no endless list of stores, and no new address once the day is full', async () => {
    expect((await subscribe({ email: 'a@b.gr', preferredStores: Array(13).fill('ab') })).success).toBe(false);
    expect((await subscribe({ email: 'a@b.gr', preferredStores: ['x'.repeat(1_000)] })).success).toBe(false);
    db.findUnique.mockResolvedValue(null);
    h.room.mockResolvedValue(false);
    expect(await subscribe({ email: 'a@b.gr', preferredStores: ['ab', 'lidl'] })).toMatchObject({ success: false, rateLimited: true });
    expect(db.upsert).not.toHaveBeenCalled();
    expect(h.mail).not.toHaveBeenCalled();
  });

  it('leaves the yes to the daily email to the click, also for a new address', async () => {
    db.findUnique.mockResolvedValue(null);
    db.upsert.mockResolvedValue({ email: 'a@b.gr', confirmToken: TOKEN, unsubToken: TOKEN });
    await subscribe({ email: 'a@b.gr' });
    const { create, update } = db.upsert.mock.calls[0][0];
    expect(create).not.toHaveProperty('newsletter');
    expect(update).not.toHaveProperty('newsletter');
    expect(h.mail).toHaveBeenCalledWith('a@b.gr', TOKEN, TOKEN, { newsletter: true });
    db.updateMany.mockResolvedValue({ count: 1 });
    await expect(confirmSubscription(form({ token: TOKEN, list: 'newsletter' }))).rejects.toThrow('done=1');
    expect(db.updateMany.mock.calls[0][0].data).toMatchObject({ newsletter: true });
  });
});

describe('links in the emails', () => {
  it('the click confirms the address and brings it back', async () => {
    db.updateMany.mockResolvedValue({ count: 1 });
    await expect(confirmSubscription(form({ token: TOKEN }))).rejects.toThrow(`redirect /subscribe/confirm?token=${TOKEN}&done=1`);
    expect(db.updateMany.mock.calls[0][0]).toMatchObject({ where: { confirmToken: TOKEN }, data: { unsubscribedAt: null } });
  });

  it('the click on a product alert saves that alert, and brings nobody back to the daily email', async () => {
    db.updateMany.mockResolvedValue({ count: 1 });
    db.findUnique.mockResolvedValue({ id: 'p' });
    h.watch.mockResolvedValue({ ok: true });
    const link = { token: TOKEN, chain: 'ab', code: '1', when: 'offer', price: '1.5' };
    await expect(confirmSubscription(form(link))).rejects.toThrow('&done=1');
    expect(h.watch.mock.calls[0].slice(1)).toEqual([{ subscriberId: 'p' }, { chain: 'ab', code: '1', onOffer: true, onDrop: false, targetPrice: 1.5 }]);
    expect(db.updateMany.mock.calls.map(([q]) => [q.where.unsubscribedAt, q.data.newsletter])).toEqual([[{ not: null }, false], [undefined, undefined]]);
    // Not saved is never «done».
    for (const [answer, problem] of [[{ ok: false, error: 'too many watches' }, 'full'], [{ ok: false, error: 'x' }, 'failed']]) {
      h.watch.mockResolvedValue(answer);
      await expect(confirmSubscription(form(link))).rejects.toThrow(`&problem=${problem}`);
    }
    h.watch.mockRejectedValue(new Error('down'));
    await expect(confirmSubscription(form(link))).rejects.toThrow('&problem=failed');
  });

  it('a product alert with a token nobody has saves nothing', async () => {
    db.updateMany.mockResolvedValue({ count: 0 });
    await expect(confirmSubscription(form({ token: TOKEN, chain: 'ab', code: '1', when: 'offer', remember: '1' }))).rejects.toThrow(/when=offer$/);
    expect(h.watch).not.toHaveBeenCalled();
    expect(h.set).not.toHaveBeenCalled();
  });

  it('the browser remembers the address only for who asked for it, and forgets who leaves', async () => {
    db.updateMany.mockResolvedValue({ count: 1 });
    db.findUnique.mockResolvedValue({ id: 'p', email: 'maria@b.gr' });
    h.watch.mockResolvedValue({ ok: true });
    const link = { token: TOKEN, chain: 'ab', code: '1', when: 'offer' };
    for (const fields of [link, { ...link, remember: '0' }, { token: TOKEN, remember: '1' }, { token: TOKEN, list: 'newsletter', remember: '1' }]) {
      await expect(confirmSubscription(form(fields))).rejects.toThrow('&done=1');
    }
    expect(h.set).not.toHaveBeenCalled();
    await expect(confirmSubscription(form({ ...link, remember: '1' }))).rejects.toThrow('&done=1');
    // The proof is out of reach for scripts; what the page can read is not the whole address.
    expect(h.set.mock.calls.map(([name, value, how]) => [name, value, Boolean(how.httpOnly)])).toEqual([
      ['pp-alerts', TOKEN, true], ['pp-alerts-to', 'ma…@b.gr', false],
    ]);
    expect(h.gone).not.toHaveBeenCalled();
    await expect(unsubscribe(form({ token: TOKEN }))).rejects.toThrow('&done=1');
    expect(h.gone.mock.calls.flat()).toEqual(['pp-alerts', 'pp-alerts-to']);
  });

  it('an unknown token is never «done», and a broken one never reaches the database', async () => {
    db.updateMany.mockResolvedValue({ count: 0 });
    await expect(unsubscribe(form({ token: TOKEN }))).rejects.toThrow(/^redirect \/subscribe\/unsubscribe\?token=[0-9a-f-]+$/);
    await expect(leaveNewsletter(form({ token: TOKEN }))).rejects.toThrow(/list=newsletter$/);
    db.updateMany.mockClear();
    for (const token of [TOKEN.slice(0, 20), 'x', '']) {
      await expect(confirmSubscription(form({ token }))).rejects.toThrow(/^redirect \/subscribe\/confirm$/);
      await expect(unsubscribe(form({ token }))).rejects.toThrow(/^redirect \/subscribe\/unsubscribe$/);
      await expect(leaveNewsletter(form({ token }))).rejects.toThrow(/^redirect \/subscribe\/unsubscribe$/);
    }
    expect(db.updateMany).not.toHaveBeenCalled();
    expect(h.capture).not.toHaveBeenCalled();
  });
});
