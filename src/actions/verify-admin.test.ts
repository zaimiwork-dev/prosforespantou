import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ ip: '1.1.1.1', compare: vi.fn(), open: vi.fn(), message: vi.fn() }));
vi.mock('bcryptjs', () => ({ default: { compare: h.compare } }));
vi.mock('@/lib/session', () => ({ createAdminSession: h.open, destroyAdminSession: vi.fn() }));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-forwarded-for': h.ip }) }));
vi.mock('@sentry/nextjs', () => ({
  withServerActionInstrumentation: (_n: string, _o: unknown, run: () => unknown) => run(),
  captureException: vi.fn(), captureMessage: h.message,
}));

beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); h.ip = '1.1.1.1'; h.compare.mockResolvedValue(false); vi.stubEnv('ADMIN_PASSWORD_HASH', 'x'); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
const MINUTE = 61_000;

describe('admin sign-in', () => {
  it('opens a session with the right password only', async () => {
    const { verifyAdminPassword } = await import('./verify-admin');
    expect((await verifyAdminPassword('wrong')).success).toBe(false);
    expect(h.open).not.toHaveBeenCalled();
    h.compare.mockResolvedValue(true);
    expect((await verifyAdminPassword('right')).success).toBe(true);
    expect(h.open).toHaveBeenCalledTimes(1);
  });

  it('a patient guesser has 30 tries a day, and the owner hears of it once', async () => {
    const { verifyAdminPassword } = await import('./verify-admin');
    for (let i = 0; i < 40; i++) { await verifyAdminPassword(`guess ${i}`); vi.advanceTimersByTime(MINUTE); }
    expect(h.compare).toHaveBeenCalledTimes(30);
    expect(h.message).toHaveBeenCalledTimes(1);
    h.ip = '2.2.2.2';
    h.compare.mockResolvedValue(true);
    expect((await verifyAdminPassword('right')).success).toBe(true); // the owner, from home
  });

  it('a crowd of addresses has 60 in ten minutes', async () => {
    const { verifyAdminPassword } = await import('./verify-admin');
    for (let i = 0; i < 80; i++) { h.ip = `10.0.0.${i}`; await verifyAdminPassword('guess'); }
    expect(h.compare).toHaveBeenCalledTimes(60);
    vi.advanceTimersByTime(601_000);
    await verifyAdminPassword('guess');
    expect(h.compare).toHaveBeenCalledTimes(61);
  });
});
