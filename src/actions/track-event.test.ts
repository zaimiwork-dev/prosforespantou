import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ count: vi.fn(), create: vi.fn(), createMany: vi.fn(), raw: vi.fn(), message: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ default: { clickEvent: { count: h.count, create: h.create, createMany: h.createMany }, $executeRaw: h.raw } }));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@sentry/nextjs', () => ({
  withServerActionInstrumentation: (_n: string, _o: unknown, run: () => unknown) => run(),
  captureException: vi.fn(),
  captureMessage: h.message,
}));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: () => true }));

const ID = '3f0c1f6e-8a4e-4f0e-9d53-1c1f8a5f2b11';
const seen = (n: number) => ({ items: Array.from({ length: n }, () => ({ discountId: ID, page: 'home' })) });

// The room is remembered between calls: each test starts with a fresh server.
async function server() {
  vi.resetModules();
  return import('./track-event');
}
beforeEach(() => {
  vi.resetAllMocks();
  h.raw.mockResolvedValue(1);
  h.createMany.mockImplementation(async ({ data }: { data: unknown[] }) => ({ count: data.length }));
});

describe('the room of a day in click_events', () => {
  it('stops writing impressions when the day is full, tells once, and still counts a click', async () => {
    h.count.mockResolvedValue(24_960);
    const { trackEvent, trackImpressions } = await server();
    expect(await trackImpressions(seen(40))).toEqual({ success: true, written: 40 });
    expect(await trackImpressions(seen(1))).toEqual({ success: true, written: 0 });
    expect(await trackImpressions(seen(50))).toEqual({ success: true, written: 0 });
    expect(h.createMany).toHaveBeenCalledTimes(1);
    expect(h.message).toHaveBeenCalledTimes(1);
    expect(h.count).toHaveBeenCalledTimes(1);
    expect(await trackEvent({ eventType: 'deal_click', discountId: ID })).toEqual({ success: true });
    expect(h.create).toHaveBeenCalledTimes(1);
  });

  it('has an end for the other events too, and no popularity without a row', async () => {
    h.count.mockResolvedValue(30_000);
    const { trackEvent } = await server();
    expect(await trackEvent({ eventType: 'deal_click', discountId: ID })).toEqual({ success: true, dropped: true });
    expect(h.create).not.toHaveBeenCalled();
    expect(h.raw).not.toHaveBeenCalled();
  });
});
