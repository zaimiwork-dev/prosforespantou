// GET /api/v1/deals — one ranked page of active offers.
//
//   ?limit=24 (1–60) &offset=0 &chain=ab[,lidl…] &category=<id>[,<id>…] &sort=hot (or unit_asc: «ανά κιλό»)
//   &cat=<group>[&sub=<id>[&leaf=<id>]]: one branch of the «Όλα τα προϊόντα» tree
//   (lib/browse-tree.ts; added 2026-12-16), by the offer's product's place.
//   With cat, category is ignored. Counts per branch: GET /api/v1/deals/tree.
//
// Several chains («Τα καταστήματά μου» in the app) are one ranked query, so
// paging and order stay right — merging per-chain pages on the phone could not.
//
// Pages come back in database rank. Like the website (DealsClient), the APP
// de-duplicates and spreads its accumulated list with the shared libs
// (dedupe-deals, interleave-deals, deal-family): those reorder across pages,
// so doing it per page on the server would let rows repeat or vanish.
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { getActiveDeals } from '@/actions/get-active-deals';
import { toDealCard } from '@/lib/api/deal-card';
import { ok, fail, param, rateLimited } from '@/lib/api/respond';
import { isBrowsePath } from '@/lib/browse-tree';

const id = z.string().regex(/^[a-z]{2,20}$/).optional();

// A list ends here instead of sending the phone to a page that answers 400
// (My Market alone has 6,000 offers).
const MAX_OFFSET = 5000;

const Query = z.object({
  limit: z.coerce.number().int().min(1).max(60).default(24),
  offset: z.coerce.number().int().min(0).max(MAX_OFFSET).default(0),
  chain: z.string().regex(/^[a-z]{2,20}(,[a-z]{2,20}){0,9}$/).optional(),
  category: z.string().max(400).optional(),
  sort: z.enum(['hot', 'expiring', 'discount', 'newest', 'price_asc', 'price_desc', 'unit_asc']).default('hot'),
  cat: id,
  sub: id,
  leaf: id,
});

export async function GET(req: Request) {
  if (rateLimited(req, 'lists', 300)) return fail(429, 'too many requests');
  const url = new URL(req.url);
  const parsed = Query.safeParse({
    limit: param(url, 'limit'),
    offset: param(url, 'offset'),
    chain: param(url, 'chain'),
    category: param(url, 'category'),
    sort: param(url, 'sort'),
    cat: param(url, 'cat'),
    sub: param(url, 'sub'),
    leaf: param(url, 'leaf'),
  });
  if (!parsed.success) return fail(400, 'invalid query');
  const q = parsed.data;
  if ((q.sub || q.leaf) && !q.cat) return fail(400, 'invalid query');
  if (q.cat && !isBrowsePath(q.cat, q.sub ?? null, q.leaf ?? null)) return fail(400, 'invalid query');
  const place = q.cat ? { cat: q.cat, sub: q.sub, leaf: q.leaf } : undefined;
  const categories = q.category ? q.category.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 8) : [];
  const chains = q.chain ? [...new Set(q.chain.split(','))] : [];

  try {
    const { deals, total } = await getActiveDeals(
      q.limit,
      q.offset,
      chains.length === 1 ? chains[0] : 'all',
      place || categories.length === 0 ? 'all' : categories.length === 1 ? categories[0] : categories,
      q.sort,
      chains.length > 1 ? chains : undefined,
      place,
    );
    const next = q.offset + deals.length;
    return ok({
      deals: deals.map(toDealCard),
      total,
      nextOffset: deals.length === q.limit && next < total && next <= MAX_OFFSET ? next : null,
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error(`[api/v1] deals unavailable:`, error);
    return fail(500, 'deals unavailable');
  }
}
