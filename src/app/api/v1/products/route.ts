// GET /api/v1/products?q=γάλα[&offset=24] — the WHOLE catalogue, on offer or
// not (lib/api/product-row): the website's /catalog search (getCatalogProducts,
// same matching and order), 24 a page. Each row opens its store item via
// /api/v1/items/:chain/:code. Searches hit the database, so rate-limited.
// Or a branch of the «Όλα τα προϊόντα» tree instead of a search (2026-12-11):
// ?cat=drinks&sub=coffee&leaf=greek — offers first, then the rest A→Z.
// v=2 (2026-12-16, actions/get-product-list): the whole list in one answer —
// every product with each store's price today, its kind and brand — so the app
// filters and sorts on the phone. `offset` and `chains` are ignored there (the
// app scopes to its stores itself). Without v, older apps get the pages above.
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { getCatalogProducts } from '@/actions/get-catalog-products';
import { getProductList } from '@/actions/get-product-list';
import { toProductRow, type ProductRow } from '@/lib/api/product-row';
import { ok, fail, param, rateLimited, timed } from '@/lib/api/respond';
import { isBrowsePath } from '@/lib/browse-tree';

const PAGE = 24;
const Id = z.string().regex(/^[a-z]{2,20}$/);
const Query = z.object({
  q: z.string().min(2).max(80).optional(),
  cat: Id.optional(),
  sub: Id.optional(),
  leaf: Id.optional(),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
  // «Μόνο τα καταστήματά μου»: ab,sklavenitis (2026-12-03).
  chains: z.string().regex(/^[a-z]{2,20}(,[a-z]{2,20}){0,9}$/).optional(),
  v: z.enum(['2']).optional(),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const parsed = Query.safeParse({
    q: param(url, 'q'), cat: param(url, 'cat'), sub: param(url, 'sub'), leaf: param(url, 'leaf'),
    offset: param(url, 'offset') ?? undefined, chains: param(url, 'chains'), v: param(url, 'v'),
  });
  if (!parsed.success) return fail(400, 'invalid query');
  const { cat, sub, leaf } = parsed.data;
  if (!parsed.data.q && !cat) return fail(400, 'q or cat required');
  if (cat && !isBrowsePath(cat, sub ?? null, leaf ?? null)) return fail(400, 'unknown branch');
  if (rateLimited(req, 'search')) return fail(429, 'too many searches');

  try {
    const t0 = performance.now();
    if (parsed.data.v === '2') {
      const r = await getProductList(parsed.data.q ? { q: parsed.data.q } : { browse: { cat: cat!, sub, leaf } });
      if (!r.success || !r.data) return fail(400, r.error ?? 'invalid query');
      return timed(ok(r.data), { db: performance.now() - t0 });
    }
    const { q, offset } = parsed.data;
    const chains = parsed.data.chains?.split(',');
    // scope 'all': every product, photo or not («every single item they sell»).
    const { products, total, searchedAs, failed } = await getCatalogProducts(q
      ? { search: q, mode: 'catalog', scope: 'all', limit: PAGE, offset, chains, elsewhere: true }
      : { mode: 'catalog', scope: 'all', limit: PAGE, offset, chains, browse: { cat, sub, leaf }, elsewhere: true });
    if (failed) return fail(500, 'products unavailable'); // never «0 found» (2027-01-01)
    const rows = products.map(toProductRow).filter((r): r is ProductRow => r !== null);
    const next = offset + PAGE;
    return timed(ok({ query: q ?? '', products: rows, total, nextOffset: next < total ? next : null, ...(searchedAs ? { searchedAs } : {}) }), { db: performance.now() - t0 });
  } catch (error) {
    Sentry.captureException(error);
    console.error('[api/v1] products unavailable:', error);
    return fail(500, 'products unavailable');
  }
}
