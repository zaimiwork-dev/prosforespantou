import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('@sentry/nextjs', () => ({ withServerActionInstrumentation: (_n: string, _o: unknown, run: () => unknown) => run(), captureException: vi.fn() }));
const admin = vi.hoisted(() => vi.fn());
vi.mock('@/lib/session', () => ({ requireAdmin: admin }));
const read = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => [{ id: 'a' }]));
vi.mock('@/lib/prisma', () => ({ default: { product: { findMany: read, count: async () => 1 } } }));

import { getProducts } from './get-products';

beforeEach(() => { read.mockClear(); admin.mockReset().mockResolvedValue({ role: 'admin' }); });

it('answers the admin only', async () => {
  expect(await getProducts({ limit: 50 })).toEqual({ products: [{ id: 'a' }], total: 1 });
  admin.mockRejectedValue(new Error('Unauthorized'));
  await expect(getProducts({ limit: 50 })).rejects.toThrow('Unauthorized');
  expect(read).toHaveBeenCalledTimes(1);
});

it('gives at most 100 at a time', async () => {
  await expect(getProducts({ limit: 100_000 })).rejects.toThrow('Invalid input');
  expect(read).not.toHaveBeenCalled();
});
