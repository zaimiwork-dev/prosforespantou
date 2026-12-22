// What one store's page shows: its 500 hottest offers, how many it has, and the
// counts for «Κατηγορίες». Built once per store and kept until the prices change.
//
// Until 2026-12-22 every visit read all the store's offers again (My Market:
// ~6,000 rows) and sent each of the 500 with every field of the offer, the
// product, the store and the leaflet: 1.1 MB of page for the ~20 fields a card
// reads.
//
// Server-only (database).
import type { Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { representativeCatalogCount } from '@/lib/catalog-run-count';
import { activePublicDealWhere } from '@/lib/public-deal-filters';
import { sharedList } from '@/lib/shared-list';
import { buildSupermarketCategoryTree } from '@/lib/supermarket-category-browser';

/** Everything DiscountCard, ProductSheet, the shopping list and the sorting read from an offer. */
export const CARD_FIELDS = {
  id: true,
  productId: true,
  productName: true,
  category: true,
  supermarket: true,
  source: true,
  originalPrice: true,
  discountedPrice: true,
  discountPercent: true,
  offerType: true,
  description: true,
  imageUrl: true,
  validFrom: true,
  validUntil: true,
  datesFromSource: true,
  createdAt: true,
  updatedAt: true,
  hotScore: true,
  priceVerdict: true,
  comparisonCount: true,
  isFeatured: true,
  featuredLabel: true,
  product: { select: { name: true, description: true, imageUrl: true, unitInfo: true } },
} satisfies Prisma.DiscountSelect;

type Row = Prisma.DiscountGetPayload<{ select: typeof CARD_FIELDS }>;
type DateField = 'validFrom' | 'validUntil' | 'createdAt' | 'updatedAt';
/** An offer as it reaches the browser: dates are ISO strings. */
export type CardOffer = Omit<Row, DateField> & Record<DateField, string>;

/** The page starts with these; the search and «Κατηγορίες» reach all the others. */
const FIRST_OFFERS = 500;

const load = sharedList('store-page:v1', async (supermarket: string) => {
  const where = activePublicDealWhere(new Date(), { supermarket });
  const orderBy: Prisma.DiscountOrderByWithRelationInput[] = [{ hotScore: 'desc' }, { validUntil: 'asc' }];
  const [offers, all, catalogRuns] = await Promise.all([
    prisma.discount.findMany({ where, orderBy, take: FIRST_OFFERS, select: CARD_FIELDS }),
    prisma.discount.findMany({
      where,
      orderBy,
      select: { category: true, subcategory: true, productName: true, imageUrl: true },
    }),
    prisma.ingestRun.findMany({
      where: { chain: supermarket, source: { in: ['catalog', 'baseline'] }, healthOk: true, scrapedItems: { gt: 0 } },
      orderBy: { finishedAt: 'desc' },
      take: 30,
      select: { scrapedItems: true },
    }),
  ]);
  return {
    // The product's picture is only a fallback for an offer without its own.
    // (sharedList turns the dates into ISO strings.)
    offers: offers.map((offer) => (offer.imageUrl && offer.product ? { ...offer, product: { ...offer.product, imageUrl: null } } : offer)) as unknown as CardOffer[],
    total: all.length,
    catalogCount: representativeCatalogCount(catalogRuns),
    categoryTree: buildSupermarketCategoryTree(all),
  };
});

/** The copy may be an hour old: what ended meanwhile is left out here. */
export function stillValid<T extends { validUntil: string }>(offers: T[], now: Date): T[] {
  return offers.filter((offer) => new Date(offer.validUntil) > now);
}

export async function getStorePage(supermarket: string, now: Date = new Date()) {
  const page = await load(supermarket);
  const offers = stillValid(page.offers, now);
  return { ...page, offers, total: page.total - (page.offers.length - offers.length) };
}
