// GET /api/v1/essentials[?chains=ab,lidl][&only=1] — «Τα βασικά της εβδομάδας»,
// the full page behind the home rail's «Δες περισσότερα»:
//
//   { deals: DealCard[] }   one best-value offer per household basic, most
//                           bought first; card.essential.label names the kind.
//
// With only=1 the picks are made INSIDE `chains` (the shopper's «μόνο τα δικά
// μου»), exactly like the home rail. Rules: lib/weekly-essentials.
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { getWeeklyEssentials } from '@/actions/get-active-deals';
import { toDealCard } from '@/lib/api/deal-card';
import { ok, fail, param, rateLimited } from '@/lib/api/respond';

const Query = z.object({
  chains: z.string().regex(/^[a-z]{2,20}(,[a-z]{2,20}){0,9}$/).optional(),
  only: z.enum(['1']).optional(),
});

export async function GET(req: Request) {
  if (rateLimited(req, 'lists', 300)) return fail(429, 'too many requests');
  const url = new URL(req.url);
  const parsed = Query.safeParse({ chains: param(url, 'chains'), only: param(url, 'only') });
  if (!parsed.success) return fail(400, 'invalid query');

  try {
    const chains = parsed.data.only === '1' ? parsed.data.chains?.split(',') : undefined;
    const rows = await getWeeklyEssentials({ chains, limit: 60 });
    // Nothing in every store is a failed read; nothing in the chosen ones can be true.
    if (rows.length === 0) return chains ? ok({ deals: [] }, null) : fail(500, 'essentials unavailable');
    return ok({ deals: rows.map((r) => toDealCard(r as never)) });
  } catch (error) {
    Sentry.captureException(error);
    console.error('[api/v1] essentials unavailable:', error);
    return fail(500, 'essentials unavailable');
  }
}
