import type { DealCard } from '@/lib/api';

/**
 * The «συνήθως X €» under a price, or null. Not beside a struck price of the
 * store's own, and not on a points offer: that one is AT the regular price, so
 * a higher «usual» one promised a price cut that is not there.
 */
export const usualPriceOf = (deal: Pick<DealCard, 'originalPrice' | 'points' | 'baseline'>): number | null =>
  deal.originalPrice == null && !deal.points && deal.baseline ? deal.baseline.price : null;
