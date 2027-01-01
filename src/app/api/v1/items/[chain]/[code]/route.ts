// GET /api/v1/items/:chain/:code — any store item, on offer or not (owner
// 2026-11-23: «we know the price of items that are not on offer, so people
// can get alerts when their item goes on offer»). The item (store name,
// photo), every price we can prove today — its own store's offer or regular
// price, then the comparison sheet's rows at other stores (lib/list-prices
// loadItemPrices) — and its price history at its own store (lib/price-timeline).
// The «Ειδοποίησέ με» watch uses the same (chain, code).
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { loadItemView } from '@/lib/item-view';
import { resolveImage } from '@/lib/api/deal-card';
import { ok, fail, rateLimited, timed } from '@/lib/api/respond';
import { properWords } from '@/lib/proper-words';
const Params = z.object({ chain: z.string().regex(/^[a-z]{2,20}$/), code: z.string().min(1).max(64) });

export async function GET(req: Request, ctx: { params: Promise<{ chain: string; code: string }> }) {
  const parsed = Params.safeParse(await ctx.params);
  if (!parsed.success) return fail(400, 'invalid item');
  if (rateLimited(req, 'items', 240)) return fail(429, 'too many requests');
  const { chain, code } = parsed.data;
  try {
    const t0 = performance.now();
    const view = await loadItemView(prisma as never, chain, code);
    if (!view) return fail(404, 'item not found');
    return timed(ok({
      // Photo made absolute: the app has no origin to resolve a site path against.
      item: { ...view.item, name: properWords(view.item.name), imageUrl: resolveImage({ imageUrl: view.item.imageUrl }) },
      // Cheapest first; kind 'offer' rows carry the offer id to open.
      prices: view.prices.map((p) => (p.name ? { ...p, name: properWords(p.name) } : p)),
      timeline: view.timeline,
    }), { db: performance.now() - t0 });
  } catch (error) {
    Sentry.captureException(error);
    console.error('[api/v1] item unavailable:', error);
    return fail(500, 'item unavailable');
  }
}
