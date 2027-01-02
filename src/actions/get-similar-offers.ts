'use server';

import prisma from '@/lib/prisma';
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { CARD_COLUMNS } from '@/lib/api/deal-card';
import { offerCategory } from '@/lib/display-category';
import { nameSimilarity } from '@/lib/offer-similarity';
import { dedupeDeals } from '@/lib/dedupe-deals';
import { activePublicDealWhere } from '@/lib/public-deal-filters';
import { dietTier, isLactoseFree, wantsPlantDrinks } from '@/lib/similar-diet';
import { tooManyCalls } from '@/lib/action-limit';
import { SAME_SHELF, similarPool, type SimilarCandidate } from '@/lib/similar-pool';

const InputSchema = z.string().uuid();
const SHOWN = 8;

// "Παρόμοιες προσφορές" under the offer detail: other active offers from the
// same department, ranked by how alike their names are to this offer (same
// brand/type floats first) and whether they stand on the same shelf.
// Same-product rows are excluded — those belong to ΣΥΓΚΡΙΣΗ ΤΙΜΗΣ above.
export async function getSimilarOffers(discountId: string) {
  return await Sentry.withServerActionInstrumentation(
    'getSimilarOffers',
    { recordResponse: false },
    async () => {
      const parsed = InputSchema.safeParse(discountId);
      if (!parsed.success || await tooManyCalls('offer', ':similar')) return [];

      try {
        const source = await prisma.discount.findUnique({
          where: { id: parsed.data },
          select: { id: true, productName: true, category: true, productId: true, product: { select: { browseCat: true, browseSub: true } } },
        });
        if (!source) return [];
        // The pool is filed by shelf. By the store's label Lidl's croissants
        // got chocolates under them, not other breads (2026-12-24).
        const aisle = offerCategory(source);
        if (!aisle) return [];

        const pool = await similarPool();
        const others = (list: SimilarCandidate[] = []) =>
          list.filter((c) => c.id !== source.id && !(source.productId && c.productId === source.productId));
        // Under a lactose-free product the aisle's hottest can hold no other
        // lactose-free one (live check 12-07), and plant milks may be filed in
        // another aisle («Σνακ & γλυκά»): both are added.
        const candidates = new Map([
          ...others(pool.aisle[aisle]),
          ...(isLactoseFree(source.productName) ? others(pool.lactoseFree[aisle]) : []),
          ...(wantsPlantDrinks(source.productName) ? others(pool.plant) : []),
        ].map((c) => [c.id, c]));

        const shelf = source.product?.browseSub;
        const alike = (c: SimilarCandidate) => nameSimilarity(source.productName, c.productName) + (shelf && c.shelf === shelf ? SAME_SHELF : 0);
        const ranked = dedupeDeals(
          [...candidates.values()]
            .map((c) => ({ ...c, sim: alike(c), tier: dietTier(source.productName, c.productName) }))
            .sort((x, y) => (x.tier - y.tier) || (y.sim - x.sim) || y.hotScore - x.hotScore)
        );
        // A few more than shown: an offer may have ended since the list was built.
        const ids = ranked.slice(0, SHOWN + 4).map((c) => c.id);

        const rows = await prisma.discount.findMany({ where: activePublicDealWhere(new Date(), { id: { in: ids } }), select: CARD_COLUMNS });
        const byId = new Map(rows.map((r) => [r.id, r]));
        return ids.flatMap((id) => byId.get(id) ?? []).slice(0, SHOWN).map((d) => ({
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
