'use server';

import prisma from '@/lib/prisma';
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { nameSimilarity } from '@/lib/offer-similarity';
import { dedupeDeals } from '@/lib/dedupe-deals';
import { activePublicDealWhere } from '@/lib/public-deal-filters';
import { dietTier, isLactoseFree, wantsPlantDrinks } from '@/lib/similar-diet';
import { similarPool, type SimilarCandidate } from '@/lib/similar-pool';

const InputSchema = z.string().uuid();

// "Παρόμοιες προσφορές" under the offer detail: other active offers from the
// same department, ranked by how alike their names are to this offer (same
// brand/type floats first), topped up with the department's hottest deals.
// Same-product rows are excluded — those belong to ΣΥΓΚΡΙΣΗ ΤΙΜΗΣ above.
export async function getSimilarOffers(discountId: string, limit = 8) {
  return await Sentry.withServerActionInstrumentation(
    'getSimilarOffers',
    { recordResponse: false },
    async () => {
      const parsed = InputSchema.safeParse(discountId);
      if (!parsed.success) return [];

      try {
        const source = await prisma.discount.findUnique({
          where: { id: parsed.data },
          select: { id: true, productName: true, category: true, productId: true },
        });
        if (!source?.category) return [];

        const pool = await similarPool();
        const others = (list: SimilarCandidate[] = []) =>
          list.filter((c) => c.id !== source.id && !(source.productId && c.productId === source.productId));
        // Under a lactose-free product the aisle's hottest can hold no other
        // lactose-free one (live check 12-07), and plant milks may be filed in
        // another aisle («Σνακ & γλυκά»): both are added.
        const candidates = new Map([
          ...others(pool.aisle[source.category]).slice(0, 120),
          ...(isLactoseFree(source.productName) ? others(pool.lactoseFree[source.category]) : []),
          ...(wantsPlantDrinks(source.productName) ? others(pool.plant) : []),
        ].map((c) => [c.id, c]));

        const ranked = dedupeDeals(
          [...candidates.values()]
            .map((c) => ({ ...c, sim: nameSimilarity(source.productName, c.productName), tier: dietTier(source.productName, c.productName) }))
            .sort((x, y) => (x.tier - y.tier) || (y.sim - x.sim) || y.hotScore - x.hotScore)
        );
        // A few more than shown: an offer may have ended since the list was built.
        const ids = ranked.slice(0, limit + 4).map((c) => c.id);

        const select = {
            id: true,
            productName: true,
            supermarket: true,
            category: true,
            discountedPrice: true,
            originalPrice: true,
            discountPercent: true,
            description: true,
            imageUrl: true,
            productId: true,
            source: true,
            hotScore: true,
            validFrom: true,
            validUntil: true,
            // Everything a card needs to render the same as anywhere else:
            // honest dates, the «κανονικά» baseline, verdict, comparison chip.
            updatedAt: true,
            datesFromSource: true,
            priceVerdict: true,
            baselinePrice: true,
            baselineAt: true,
            impliedPercent: true,
            comparisonCount: true,
            isCheapestInCluster: true,
        } as const;
        const rows = await prisma.discount.findMany({ where: activePublicDealWhere(new Date(), { id: { in: ids } }), select });
        const byId = new Map(rows.map((r) => [r.id, r]));
        return ids.flatMap((id) => byId.get(id) ?? []).slice(0, limit).map((d) => ({
          ...d,
          validFrom: d.validFrom.toISOString(),
          validUntil: d.validUntil.toISOString(),
          updatedAt: d.updatedAt.toISOString(),
        }));
      } catch (error) {
        Sentry.captureException(error);
        console.error('Error fetching similar offers:', error);
        return [];
      }
    }
  );
}
