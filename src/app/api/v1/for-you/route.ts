// POST /api/v1/for-you — «Για σένα», the personalised home rail.
//
//   body  { items: [{ productId?, offerId?, title, category?, chain?, type?,
//                     score, days, strong }], chains?, only?, exclude?, skip?, limit? }
//   reply { deals: DealCard[], features: [{ label, level }] }
//         | { deals: [], reason: 'not-enough-data' }   (the app then shows no rail)
//
// The phone keeps the taste profile and sends only the summary above; nothing
// is stored here and nothing is cached per shopper (no-store). Rules: lib/for-you.
import * as Sentry from '@sentry/nextjs';
import { getForYou } from '@/actions/get-for-you';
import { toDealCard } from '@/lib/api/deal-card';
import { ForYouRequest } from '@/lib/for-you';
import { ok, fail, preflight, rateLimited, timed } from '@/lib/api/respond';

export function OPTIONS() {
  return preflight();
}

export async function POST(req: Request) {
  if (rateLimited(req, 'for-you', 60)) return fail(429, 'too many requests');
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail(400, 'invalid json');
  }
  const parsed = ForYouRequest.safeParse(body);
  if (!parsed.success) return fail(400, 'invalid body');

  const t0 = performance.now();
  try {
    const r = await getForYou(parsed.data);
    const res = r.reason
      ? ok({ deals: [], reason: r.reason }, null)
      : ok({ deals: r.rows.map((row) => toDealCard(row as never)), features: r.features }, null);
    return timed(res, { total: performance.now() - t0 });
  } catch (error) {
    Sentry.captureException(error);
    console.error('[api/v1] for-you unavailable:', error);
    return fail(500, 'for-you unavailable');
  }
}
