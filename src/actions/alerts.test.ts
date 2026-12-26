import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ find: vi.fn(), deleteMany: vi.fn(), options: [] as { recordResponse: boolean }[] }));
vi.mock('@/lib/prisma', () => ({ default: { subscriber: { findFirst: h.find }, alert: { deleteMany: h.deleteMany } } }));
vi.mock('@/lib/product-watches', () => ({ listWatches: vi.fn(), removeWatch: vi.fn() }));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-forwarded-for': '10.0.0.1' }) }));
vi.mock('@sentry/nextjs', () => ({
  withServerActionInstrumentation: (_n: string, o: { recordResponse: boolean }, run: () => unknown) => { h.options.push(o); return run(); },
  captureException: vi.fn(),
}));

import { createAlert, deleteAlert, deleteWatch, getAlerts } from './alerts';

const TOKEN = '3f0c1f6e-8a4e-4f0e-9d53-1c1f8a5f2b11';
const OTHER = '9b2d7c44-1c0b-4b8e-8f6f-7a3d5e9c0a22';
beforeEach(() => { h.find.mockReset(); h.deleteMany.mockReset(); h.options.length = 0; });

describe('the alerts page actions', () => {
  it('delete only an alert of the person with the token', async () => {
    h.find.mockResolvedValue({ id: 'person' });
    h.deleteMany.mockResolvedValue({ count: 1 });
    expect(await deleteAlert(TOKEN, OTHER)).toEqual({ success: true });
    expect(h.deleteMany).toHaveBeenCalledWith({ where: { id: OTHER, subscriberId: 'person' } });
    expect((await deleteAlert(TOKEN, 'x')).success).toBe(false);
    expect(h.deleteMany).toHaveBeenCalledTimes(1);
  });

  it('never hand what a person watches to Sentry', async () => {
    await getAlerts('x'); await createAlert({}); await deleteAlert('x', 'x'); await deleteWatch('x', 'x');
    expect(h.options.map((o) => o.recordResponse)).toEqual([false, false, false, false]);
  });

  it('stop answering an address that keeps guessing', async () => {
    h.find.mockResolvedValue(null);
    for (let i = 0; i < 80; i++) await getAlerts(OTHER);
    expect(h.find.mock.calls.length).toBeLessThanOrEqual(60);
    expect(await getAlerts(OTHER)).toMatchObject({ success: false, error: 'Πολλές προσπάθειες. Δοκίμασε σε λίγο.' });
  });
});
