// POST /api/v1/for-you — «Για σένα», the personalised home rail.
//
//   body  { items: [{ productId?, offerId?, title, category?, chain?, type?,
//                     score, days, strong, every?, since? }],
//           chains?, only?, exclude?, skip?, limit?, fill?, shown?, hidden? }
//   reply { deals: DealCard[], features: [{ label, level }], personal }
//         | { deals: [], reason: 'not-enough-data' }   (the app then shows no rail)
//
// v2 (`fill: true`, the 2026-12-15 home): the list is always completed with
// discovery offers, `personal` says how many are from the shopper's own taste
// (the app puts the row first once there are enough), and `reason` is still
// set while the profile is not active.
//
// The phone keeps the taste profile and sends only the summary above; nothing
// is stored here and nothing is cached per shopper (no-store). Rules: lib/for-you.
import * as Sentry from '@sentry/nextjs';
import { getForYou } from '@/actions/get-for-you';
import { toDealCard } from '@/lib/api/deal-card';
import { ForYouRequest } from '@/lib/for-you';
import { ok, fail, preflight, rateLimited, readJson, timed } from '@/lib/api/respond';

export function OPTIONS() {
  return preflight();
}

export async function POST(req: Request) {
  if (rateLimited(req, 'for-you', 60)) return fail(429, 'too many requests');
  // 150 products and four lists of ids, all at their longest, are about 190 KB.
  const parsed = ForYouRequest.safeParse(await readJson(req, 256_000));
  if (!parsed.success) return fail(400, 'invalid body');

  const t0 = performance.now();
  try {
    const r = await getForYou(parsed.data);
    const res = r.rows.length === 0
      ? ok({ deals: [], reason: r.reason ?? 'not-enough-data' }, null)
      : ok({ deals: r.rows.map((row) => toDealCard(row as never)), features: r.features, personal: r.personal, ...(r.reason ? { reason: r.reason } : {}) }, null);
    return timed(res, { total: performance.now() - t0 });
  } catch (error) {
    Sentry.captureException(error);
    console.error('[api/v1] for-you unavailable:', error);
    return fail(500, 'for-you unavailable');
  }
}
