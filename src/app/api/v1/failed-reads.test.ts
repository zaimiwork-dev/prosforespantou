import { beforeEach, describe, expect, it, vi } from 'vitest';

// 2027-01-01: the database took no more connections for four minutes, and a search answered
// «0 προϊόντα», kept at the edge for everybody. A read that went wrong is never «none».
const h = vi.hoisted(() => ({ catalogue: {} as object, comparison: [] as unknown[], offer: {} as object }));
vi.mock('@sentry/nextjs', () => ({ captureException: () => {} }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: () => true }));
vi.mock('@/lib/prisma', () => ({ default: { discount: { findUnique: async () => h.offer } } }));
vi.mock('@/actions/get-catalog-products', () => ({ getCatalogProducts: async () => h.catalogue }));
vi.mock('@/actions/get-product-list', () => ({ getProductList: async () => ({ success: false }) }));
vi.mock('@/actions/get-price-comparison', () => ({ getPriceComparison: async () => h.comparison }));
vi.mock('@/actions/get-price-history', () => ({ getPriceHistory: async () => ({ points: [] }) }));
vi.mock('@/actions/get-price-timeline', () => ({ getPriceTimeline: async () => null }));
vi.mock('@/actions/get-similar-offers', () => ({ getSimilarOffers: async () => [] }));

import { FAILED_READ } from '@/lib/failed-read';
import { GET as offer } from './offers/[id]/route';
import { GET as products } from './products/route';

const ID = '3f0c1f6e-8a4e-4f0e-9d53-1c1f8a5f2b11';
const search = () => products(new Request('https://example.test/api/v1/products?q=γαλα'));
const page = () => offer(new Request(`https://example.test/api/v1/offers/${ID}`), { params: Promise.resolve({ id: ID }) });
const kept = (r: Response) => r.headers.get('cache-control') !== 'no-store';

beforeEach(() => {
  h.offer = {
    id: ID, supermarket: 'ab', productName: 'Γάλα 1lt', category: 'Γαλακτοκομικά & Είδη Ψυγείου', discountedPrice: 1.99, originalPrice: null, isActive: true,
    validFrom: new Date(), validUntil: new Date(Date.now() + 86_400_000), createdAt: new Date(), updatedAt: new Date(), product: null,
  };
});

describe('app API: a failed read', () => {
  it('a search that could not be read failed; one that found nothing found nothing', async () => {
    h.catalogue = { products: [], total: 0, failed: true };
    const failed = await search();
    expect([failed.status, kept(failed)]).toEqual([500, false]);
    h.catalogue = { products: [], total: 0 };
    expect((await search()).status).toBe(200);
  });

  it('a product page without its comparison failed; one sold nowhere else is answered', async () => {
    h.comparison = FAILED_READ;
    const failed = await page();
    expect([failed.status, kept(failed)]).toEqual([500, false]);
    h.comparison = [];
    const alone = await page();
    expect([alone.status, (await alone.json()).comparison]).toEqual([200, []]);
  });
});
