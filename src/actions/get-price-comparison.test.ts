import { beforeEach, expect, it, vi } from 'vitest';

const sentry = vi.hoisted(() => vi.fn());
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@sentry/nextjs', () => ({ withServerActionInstrumentation: (_n: string, _o: unknown, run: () => unknown) => run(), captureException: sentry }));
const db = vi.hoisted(() => ({ offer: vi.fn(async (..._args: unknown[]) => null) }));
vi.mock('@/lib/prisma', () => ({ default: { discount: { findUnique: db.offer } } }));

import { getPriceComparison } from './get-price-comparison';

beforeEach(() => { db.offer.mockClear(); sentry.mockClear(); });

it('asks the database only for an offer id', async () => {
  for (const id of ['wp-login.php', '', null, { not: '' }]) expect(await getPriceComparison(id as never)).toEqual([]);
  expect(db.offer).not.toHaveBeenCalled();
  expect(await getPriceComparison('7b0d2c1e-5a4f-4c3b-8a2d-1e0f9c8b7a6d')).toEqual([]);
  expect(db.offer).toHaveBeenCalledTimes(1);
  expect(sentry).not.toHaveBeenCalled();
});
