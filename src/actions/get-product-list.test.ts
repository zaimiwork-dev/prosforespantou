import { expect, it, vi } from 'vitest';

vi.mock('@sentry/nextjs', () => ({ withServerActionInstrumentation: (_n: string, _o: unknown, run: () => unknown) => run(), captureException: vi.fn() }));
vi.mock('@/lib/shared-list', () => ({ sharedList: (_key: string, build: unknown) => build }));
vi.mock('@/actions/get-suggest-index', () => ({ getSuggestIndex: vi.fn() }));

// 2,000 products of one shelf; the last ten are on offer.
const PRODUCTS = Array.from({ length: 2000 }, (_, i) => ({
  id: `p${String(i).padStart(4, '0')}`, name: `Καθαριστικό ${i}`, brand: null, unitInfo: null, imageUrl: null, updatedAt: new Date(0), browseCat: 'home', browseSub: null, browseLeaf: null,
}));
const OFFERS = PRODUCTS.slice(-10).map((p) => ({
  id: `o-${p.id}`, productId: p.id, supermarket: 'ab', discountedPrice: 1.5, originalPrice: 2, discountPercent: 25, validUntil: new Date('2026-12-31'), chainItemcode: p.id,
}));
type Ids = { in?: string[]; notIn?: string[] };
vi.mock('@/lib/prisma', () => ({
  default: {
    product: {
      findMany: async ({ where, take = Infinity }: { where: { id?: Ids }; take?: number }) => PRODUCTS
        .filter((p) => (where.id?.in ? where.id.in.includes(p.id) : !where.id?.notIn?.includes(p.id))).slice(0, take),
    },
    discount: { findMany: async () => OFFERS },
    chainProductMapping: { findMany: async () => [] },
    $queryRaw: async (_sql: unknown, ids: string[]) => ids.map((pid) => ({ pid, chain: 'ab', code: pid, price: 2 })),
  },
}));

import { BROWSE_TREE } from '@/lib/browse-tree';
import { getProductList } from './get-product-list';

it('a big shelf keeps everything that is on offer', async () => {
  const { data } = await getProductList({ browse: { cat: BROWSE_TREE[0].id } });
  const onOffer = data!.products.filter((p) => p.prices.some((x) => x.offer)).map((p) => p.id);
  expect(onOffer.sort()).toEqual(OFFERS.map((o) => o.productId));
  expect(data!.total).toBe(1200);
});
