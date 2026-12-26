import { SUPERMARKETS } from './constants.js';

// Public deal visibility guard.
//
// My Market's /offers scrape can over-classify plain catalog rows as offers
// when a card has no reference price and no printed offer label. Keep those
// rows in the database for audit/resolution, but do not present them as public
// deals until a stricter scraper run proves the promotion.
export const PUBLIC_DEAL_VISIBILITY_WHERE = {
  OR: [
    { supermarket: { not: 'mymarket' } },
    { originalPrice: { not: null } },
    { description: { not: null } },
  ],
};

const STORE_IDS = new Set<string>(SUPERMARKETS.map((s: { id: string }) => s.id));
/**
 * The stores a visitor asks for, as part of a list's cache key: ones we know,
 * each once, in one order. Every invented name would be a list of its own, and
 * the month's cache writes are counted (lib/shared-list). Nothing left of a
 * question about stores means «no offers», not «every store».
 */
export const knownStores = (ids: readonly string[]): string[] => [...new Set(ids)].filter((id) => STORE_IDS.has(id)).sort();

export function withPublicDealVisibility(where: Record<string, any> = {}) {
  const existingAnd = where.AND ? (Array.isArray(where.AND) ? where.AND : [where.AND]) : [];
  return {
    ...where,
    AND: [...existingAnd, PUBLIC_DEAL_VISIBILITY_WHERE],
  };
}

export function activePublicDealWhere(now = new Date(), where: Record<string, any> = {}) {
  return withPublicDealVisibility({
    isActive: true,
    validUntil: { gt: now },
    ...where,
  });
}
