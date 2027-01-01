import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ reports: vi.fn(), installs: vi.fn(), message: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ default: { priceReport: { count: h.reports }, appInstall: { count: h.installs } } }));
vi.mock('@sentry/nextjs', () => ({ captureMessage: h.message }));

beforeEach(() => { vi.resetAllMocks(); vi.resetModules(); vi.useFakeTimers({ now: new Date('2027-01-02T10:00:00Z') }); });

describe('dayRoom', () => {
  it('counts the day once a minute, adds what it let in, and tells once when the day is full', async () => {
    h.reports.mockResolvedValue(1_998);
    const { dayRoom } = await import('./day-room');
    expect([await dayRoom('priceReport'), await dayRoom('priceReport'), await dayRoom('priceReport'), await dayRoom('priceReport')]).toEqual([true, true, false, false]);
    expect(h.reports).toHaveBeenCalledTimes(1);
    expect(h.reports.mock.calls[0][0].where).toEqual({ createdAt: { gte: new Date('2027-01-02T00:00:00Z') } });
    expect(h.message).toHaveBeenCalledTimes(1);
  });

  it('a new day has new room, and an install counts by its first day', async () => {
    h.installs.mockResolvedValueOnce(20_000).mockResolvedValueOnce(0);
    const { dayRoom } = await import('./day-room');
    expect(await dayRoom('appInstall')).toBe(false);
    vi.setSystemTime(new Date('2027-01-03T00:00:05Z'));
    expect(await dayRoom('appInstall')).toBe(true);
    expect(h.installs.mock.calls[1][0].where).toEqual({ firstSeenAt: { gte: new Date('2027-01-03T00:00:00Z') } });
  });
});
