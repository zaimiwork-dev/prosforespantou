// GET /api/v1/browse[?chains=ab,lidl] — the «Όλα τα προϊόντα» tree (groups →
// subgroups → third level, lib/browse-tree.ts) with how many products each
// holds and how many are on offer today. Empty branches are left out. The
// products of a branch: GET /api/v1/products?cat=…&sub=…&leaf=….
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { getBrowseTree } from '@/actions/get-browse-tree';
import { ok, fail, param, rateLimited } from '@/lib/api/respond';

const Query = z.object({ chains: z.string().regex(/^[a-z]{2,20}(,[a-z]{2,20}){0,9}$/).optional() });

export async function GET(req: Request) {
  if (rateLimited(req, 'lists', 300)) return fail(429, 'too many requests');
  const url = new URL(req.url);
  const parsed = Query.safeParse({ chains: param(url, 'chains') });
  if (!parsed.success) return fail(400, 'invalid query');
  try {
    const groups = await getBrowseTree({ chains: parsed.data.chains?.split(',') });
    return ok({ groups });
  } catch (error) {
    Sentry.captureException(error);
    console.error('[api/v1] browse unavailable:', error);
    return fail(500, 'browse unavailable');
  }
}
