'use server';

import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { tooManyCalls } from '@/lib/action-limit';
import { activePublicDealWhere, knownStores } from '@/lib/public-deal-filters';
import { CARD_FIELDS } from '@/lib/store-page';
import { filed } from '@/lib/display-category';
import { sharedList } from '@/lib/shared-list';
import { supermarketBrowsePath } from '@/lib/supermarket-category-browser';

const InputSchema = z.object({
  supermarket: z.string().min(1).max(40),
  topKey: z.enum(['food', 'drinks', 'personal', 'home', 'baby', 'pets', 'other']),
  groupKey: z.string().min(1).max(50),
  leafKey: z.string().min(1).max(50).nullable().optional(),
  offset: z.number().int().min(0).optional().default(0),
  limit: z.number().int().min(1).max(60).optional().default(48),
});

// Where each of a store's offers stands in «Κατηγορίες», in the order of the shelf. The place is
// worked out in code (lib/supermarket-category-browser), so the whole store has to be read for
// it: once until the prices change, and the page below loads only its own cards. Until 2027-01-02
// every tap on a category read the store again (My Market's food: 650 KB).
const shelvesOf = sharedList('store-shelves:v1', async (supermarket: string) => {
  const offers = await prisma.discount.findMany({
    where: activePublicDealWhere(new Date(), { supermarket }),
    // Biggest provable discount first, cheapest among equals — category
    // browsing must read as an ordered shelf, not hotScore jitter.
    orderBy: [
      { discountPercent: { sort: 'desc', nulls: 'last' } },
      { discountedPrice: 'asc' },
      // Most rows tie (no percent, 1,99 €): without this an offer could
      // come on two pages and another on none.
      { id: 'asc' },
    ],
    select: {
      id: true,
      category: true,
      subcategory: true,
      productName: true,
      product: { select: { browseCat: true, browseSub: true } },
    },
  });
  const shelves: Record<string, string[]> = {};
  for (const offer of filed(offers)) {
    const { topKey, groupKey, leafKey } = supermarketBrowsePath(offer);
    (shelves[`${topKey}/${groupKey}`] ??= []).push(offer.id);
    if (leafKey) (shelves[`${topKey}/${groupKey}/${leafKey}`] ??= []).push(offer.id);
  }
  return shelves;
}, { inMemory: true });

/**
 * `next`: where the following page begins (an ended offer leaves a page shorter than it was).
 * `failed`: the list could not be read; `total: 0` is then not «no offers».
 */
export async function browseSupermarketDeals(rawInput: unknown) {
  return await Sentry.withServerActionInstrumentation('browseSupermarketDeals', { recordResponse: true }, async () => {
    const parsed = InputSchema.safeParse(rawInput);
    if (!parsed.success) return { deals: [], total: 0 };
    const { topKey, groupKey, leafKey, offset, limit } = parsed.data;
    const [supermarket] = knownStores([parsed.data.supermarket]);
    if (!supermarket) return { deals: [], total: 0 };
    if (await tooManyCalls('shelves')) return { deals: [], total: 0, failed: true };

    try {
      const shelves = await shelvesOf(supermarket);
      const key = [topKey, groupKey, ...(leafKey ? [leafKey] : [])].join('/');
      const shelf = Object.hasOwn(shelves, key) ? shelves[key] : [];
      const pageIds = shelf.slice(offset, offset + limit);
      const next = offset + pageIds.length;
      if (pageIds.length === 0) return { deals: [], total: shelf.length, next: shelf.length };

      const rows = await prisma.discount.findMany({
        // The list may be an hour old: what ended meanwhile is left out here.
        where: activePublicDealWhere(new Date(), { id: { in: pageIds } }),
        select: CARD_FIELDS,
      });
      const byId = new Map(filed(rows).map((row) => [row.id, row]));
      const deals = pageIds
        .map((id) => byId.get(id))
        .filter(Boolean)
        .map((deal) => ({
          ...deal,
          validFrom: deal!.validFrom?.toISOString?.() ?? deal!.validFrom,
          validUntil: deal!.validUntil?.toISOString?.() ?? deal!.validUntil,
          createdAt: deal!.createdAt?.toISOString?.() ?? deal!.createdAt,
          updatedAt: deal!.updatedAt?.toISOString?.() ?? deal!.updatedAt,
        }));

      return { deals, total: shelf.length, next };
    } catch (error) {
      Sentry.captureException(error);
      console.error('Error browsing supermarket category:', error);
      return { deals: [], total: 0, failed: true };
    }
  });
}
