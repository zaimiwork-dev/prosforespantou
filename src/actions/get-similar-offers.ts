'use server';

import prisma from '@/lib/prisma';
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { nameSimilarity } from '@/lib/offer-similarity';
import { dedupeDeals } from '@/lib/dedupe-deals';
import { dietTier, isLactoseFree, isPlantDrink, wantsPlantDrinks } from '@/lib/similar-diet';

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

        const now = new Date();
        const base = {
          isActive: true,
          validUntil: { gt: now },
          NOT: { id: source.id },
          ...(source.productId ? { OR: [{ productId: null }, { productId: { not: source.productId } }] } : {}),
        };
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
        const sameAisle = prisma.discount.findMany({
          where: { ...base, category: source.category },
          orderBy: [{ hotScore: 'desc' }, { id: 'asc' }],
          take: 120,
          select,
        });
        // Under a lactose-free milk, plant milks from any aisle (some are filed
        // under «Σνακ & γλυκά»): the regex below keeps only real plant drinks.
        const plant = wantsPlantDrinks(source.productName)
          ? prisma.discount.findMany({
              where: {
                ...base,
                AND: [{ OR: ['ρόφημα', 'ροφημα', 'Ρόφημα', 'ΡΟΦΗΜΑ', 'drink', 'Drink', 'DRINK', 'Alpro', 'ALPRO', 'Oatly', 'OATLY'].map((w) => ({ productName: { contains: w } })) }],
              },
              orderBy: [{ hotScore: 'desc' }, { id: 'asc' }],
              take: 80,
              select,
            })
          : Promise.resolve([]);
        // The aisle's 120 hottest can hold no other lactose-free milk at all
        // (live check 12-07: only plant drinks came up), so ask for them.
        const lactoseFree = isLactoseFree(source.productName)
          ? prisma.discount.findMany({
              where: {
                ...base,
                category: source.category,
                AND: [{ OR: ['λακτόζη', 'Λακτόζη', 'ΛΑΚΤΟΖΗ', 'λακτοζη', 'Λακτοζη', 'lactose', 'Lactose', 'LACTOSE'].map((w) => ({ productName: { contains: w } })) }],
              },
              orderBy: [{ hotScore: 'desc' }, { id: 'asc' }],
              take: 80,
              select,
            })
          : Promise.resolve([]);
        const [aisle, plantRows, lfRows] = await Promise.all([sameAisle, plant, lactoseFree]);
        const seen = new Set(aisle.map((c) => c.id));
        const extra = [
          ...lfRows.filter((c) => isLactoseFree(c.productName)),
          ...plantRows.filter((c) => isPlantDrink(c.productName)),
        ].filter((c) => !seen.has(c.id) && (seen.add(c.id), true));
        const candidates = [...aisle, ...extra];

        const ranked = dedupeDeals(
          candidates
            .map((c) => ({ ...c, sim: nameSimilarity(source.productName, c.productName), tier: dietTier(source.productName, c.productName) }))
            .sort((a, b) => (a.tier - b.tier) || (b.sim - a.sim) || (b.hotScore ?? 0) - (a.hotScore ?? 0))
        ).slice(0, limit);

        return ranked.map(({ sim: _sim, tier: _tier, ...d }) => ({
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
