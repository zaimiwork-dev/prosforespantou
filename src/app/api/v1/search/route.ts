// GET /api/v1/search?q=γάλα[&chain=ab] — the website's search (searchDeals:
// accent/ς-insensitive matching, synonym expansion, search-rank ordering),
// up to 60 cards (200 of one kind), `total` found (additive, 2026-12-22), plus `facets` («what kind?» chips for the whole result set;
// `type=<key>` keeps one kind; the URL is the CDN cache key, so type is in it).
// searchedAs (additive, 2027-01-01): no product has all the words, these were looked for instead
// («σαρδέλα κονσέρβα» → «σαρδέλα»); `strong` is then 0, which older apps already say correctly.
// Searches hit the database, so this one is rate-limited.
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { searchDealsFaceted } from '@/actions/search-deals';
import { toDealCard } from '@/lib/api/deal-card';
import { ok, fail, param, rateLimited, timed } from '@/lib/api/respond';

const Query = z.object({
  q: z.string().min(2).max(80),
  // One store, or several («Μόνο τα καταστήματά μου», 2026-12-02): ab,sklavenitis
  chain: z.string().regex(/^[a-z]{2,20}(,[a-z]{2,20}){0,9}$/).optional(),
  // The shopper's stores, ranked a little higher (not a filter), 2026-12-03.
  prefer: z.string().regex(/^[a-z]{2,20}(,[a-z]{2,20}){0,9}$/).optional(),
  // One «what kind?» key from the answer's `facets` («drinks/coffee/greek»), 2026-12-14.
  type: z.string().regex(/^[a-z]{2,20}(\/[a-z]{2,20}){1,2}$/).optional(),
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const parsed = Query.safeParse({ q: param(url, 'q'), chain: param(url, 'chain'), prefer: param(url, 'prefer'), type: param(url, 'type') });
  if (!parsed.success) return fail(400, 'invalid query');
  if (rateLimited(req, 'search')) return fail(429, 'too many searches');

  try {
    const t0 = performance.now();
    const chains = parsed.data.chain?.split(',');
    const { rows, facets, total, searchedAs } = await searchDealsFaceted(parsed.data.q, chains && chains.length > 1 ? chains : chains?.[0], parsed.data.prefer?.split(',') ?? [], parsed.data.type);
    const t1 = performance.now();
    // strong: how many of the first deals are full matches (the rest were also
    // found — only «με φέτα», a word missing, 0% beer). Additive, 2026-12-03.
    const strong = rows.findIndex((r) => !r.strongMatch);
    const body = { query: parsed.data.q, deals: rows.map(toDealCard), strong: strong === -1 ? rows.length : strong, facets, total, ...(searchedAs ? { searchedAs } : {}) };
    return timed(ok(body), { db: t1 - t0, cards: performance.now() - t1 });
  } catch (error) {
    Sentry.captureException(error);
    console.error(`[api/v1] search unavailable:`, error);
    return fail(500, 'search unavailable');
  }
}
