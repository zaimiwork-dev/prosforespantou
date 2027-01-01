// GET /api/v1/popular[?chains=ab,lidl][&only=1] — «Τα πιο δημοφιλή», the page
// behind the home rail's «Όλες» (owner 2026-12-16):
//
//   { deals: DealCard[] }   offers on what people buy most — products most of
//                           the stores we follow sell, our shoppers' picks
//                           first once there are enough (lib/popular).
//
// With only=1 the offers come from `chains` only, like the home rail.
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { getPopular } from '@/actions/get-feed';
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
    const rows = await getPopular({ chains, limit: 60 });
    // Nothing in every store is a failed read; nothing in the chosen ones can be true.
    if (rows.length === 0) return chains ? ok({ deals: [] }, null) : fail(500, 'popular unavailable');
    return ok({ deals: rows.map((r) => toDealCard(r as never)) });
  } catch (error) {
    Sentry.captureException(error);
    console.error('[api/v1] popular unavailable:', error);
    return fail(500, 'popular unavailable');
  }
}
