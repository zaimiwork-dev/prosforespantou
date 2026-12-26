import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }));
vi.mock('@/lib/prisma', () => ({ default: {
  store: { upsert: async () => ({ id: 'store' }) },
  leaflet: {
    create: async ({ data }: { data: Record<string, unknown> }) => { h.rows.push({ ...data, id: 'l', createdAt: new Date() }); return { id: 'l' }; },
    findMany: async () => h.rows,
  },
} }));
vi.mock('@/lib/session', () => ({ requireAdmin: async () => {} }));
vi.mock('@/lib/leaflet-prune', () => ({ pruneExpiredDatelessLeaflets: async () => {} }));
vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }));
vi.mock('@sentry/nextjs', () => ({
  withServerActionInstrumentation: (_n: string, _o: unknown, run: () => unknown) => run(),
  captureException: vi.fn(),
}));

import { createLeaflet, listLeaflets } from './leaflet-actions';

describe('a leaflet typed by hand', () => {
  it('lasts to the end of its last day in Greece, and the list shows the days that were typed', async () => {
    expect(await createLeaflet({ supermarket: 'ab', validFrom: '2026-12-28', validUntil: '2026-12-31' })).toEqual({ success: true, id: 'l' });
    expect(h.rows[0].validUntil).toEqual(new Date('2026-12-31T21:59:59.000Z'));
    const { leaflets } = await listLeaflets();
    expect(leaflets[0]).toMatchObject({ validFrom: '2026-12-28', validUntil: '2026-12-31' });
  });
});
