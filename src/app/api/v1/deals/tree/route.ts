// GET /api/v1/deals/tree[?chain=ab,lidl] — the «Όλα τα προϊόντα» tree for the
// offers screen: groups → subgroups → (some) a third level, each with how
// many offers it holds today (the rows GET /api/v1/deals?cat=…&sub=…&leaf=…
// lists, so a chip's number is the list's number) and a photo. Empty branches
// are left out. Added 2026-12-16 (owner: sub-categories on Προσφορές).
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { getOfferTree } from '@/actions/get-offer-tree';
import { ok, fail, param, rateLimited } from '@/lib/api/respond';

const Query = z.object({ chain: z.string().regex(/^[a-z]{2,20}(,[a-z]{2,20}){0,9}$/).optional() });

export async function GET(req: Request) {
  if (rateLimited(req, 'lists', 300)) return fail(429, 'too many requests');
  const url = new URL(req.url);
  const parsed = Query.safeParse({ chain: param(url, 'chain') });
  if (!parsed.success) return fail(400, 'invalid query');
  try {
    const groups = await getOfferTree({ chains: parsed.data.chain?.split(',') });
    return ok({ groups });
  } catch (error) {
    Sentry.captureException(error);
    console.error('[api/v1] deals tree unavailable:', error);
    return fail(500, 'deals tree unavailable');
  }
}
