// GET /api/v1/products?q=γάλα[&offset=24] — the WHOLE catalogue, on offer or
// not (lib/api/product-row): the website's /catalog search (getCatalogProducts,
// same matching and order), 24 a page. Each row opens its store item via
// /api/v1/items/:chain/:code. Searches hit the database, so rate-limited.
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { getCatalogProducts } from '@/actions/get-catalog-products';
import { toProductRow, type ProductRow } from '@/lib/api/product-row';
import { ok, fail, param, rateLimited, timed } from '@/lib/api/respond';

const PAGE = 24;
const Query = z.object({
  q: z.string().min(2).max(80),
  offset: z.coerce.number().int().min(0).max(2400).default(0),
  // «Μόνο τα καταστήματά μου»: ab,sklavenitis (2026-12-03).
  chains: z.string().regex(/^[a-z]{2,20}(,[a-z]{2,20}){0,9}$/).optional(),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const parsed = Query.safeParse({ q: param(url, 'q'), offset: param(url, 'offset') ?? undefined, chains: param(url, 'chains') });
  if (!parsed.success) return fail(400, 'invalid query');
  if (rateLimited(req, 'search')) return fail(429, 'too many searches');

  try {
    const t0 = performance.now();
    const { q, offset } = parsed.data;
    const chains = parsed.data.chains?.split(',');
    // scope 'all': every product, photo or not («every single item they sell»).
    const { products, total } = await getCatalogProducts({ search: q, mode: 'catalog', scope: 'all', limit: PAGE, offset, chains });
    const rows = products.map(toProductRow).filter((r): r is ProductRow => r !== null);
    const next = offset + PAGE;
    return timed(ok({ query: q, products: rows, total, nextOffset: next < total ? next : null }), { db: performance.now() - t0 });
  } catch (error) {
    Sentry.captureException(error);
    console.error('[api/v1] products unavailable:', error);
    return fail(500, 'products unavailable');
  }
}
