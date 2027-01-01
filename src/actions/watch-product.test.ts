import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ find: vi.fn(), update: vi.fn(), mail: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ default: {
  subscriber: { findUnique: h.find, update: h.update },
  chainProductMapping: { findUnique: async () => ({ supermarket: 'ab', chainItemcode: '1' }) },
} }));
vi.mock('@/lib/product-watches', () => ({ saveWatch: async () => ({ ok: true }) }));
vi.mock('@/lib/email', () => ({ sendConfirmationEmail: h.mail }));
vi.mock('@/lib/day-room', () => ({ dayRoom: async () => true }));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@sentry/nextjs', () => ({
  withServerActionInstrumentation: (_n: string, _o: unknown, run: () => unknown) => run(),
  captureException: vi.fn(),
}));

import { watchProductByEmail } from './watch-product';

beforeEach(() => vi.clearAllMocks());

describe('watchProductByEmail', () => {
  it('asks a person who had left to confirm again, for alerts and not for the daily email', async () => {
    h.find.mockResolvedValue({ id: 'p', email: 'a@b.gr', confirmedAt: new Date(), unsubscribedAt: new Date(), newsletter: true, confirmToken: 'c', unsubToken: 'u' });
    const res = await watchProductByEmail({ email: 'A@b.gr', chain: 'ab', code: '1', onOffer: true, onDrop: false, targetPrice: null });
    expect(res).toEqual({ success: true, needsConfirm: true });
    expect(h.update.mock.calls[0][0].data).toEqual({ unsubscribedAt: null, confirmedAt: null, newsletter: false });
    expect(h.mail).toHaveBeenCalledWith('a@b.gr', 'c', 'u');
  });
});
