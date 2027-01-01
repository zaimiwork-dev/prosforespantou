import type { DealCard } from '@/lib/api';
import { formatPrice } from '@/lib/format';

/**
 * The «κανονικά X €» under a price, or null («συνήθως» until r10: on offer most
 * days, an item does not usually cost its regular price). Not beside a struck price of the
 * store's own, and not on a points offer: that one is AT the regular price, so
 * a higher «usual» one promised a price cut that is not there.
 */
export const usualPriceOf = (deal: Pick<DealCard, 'originalPrice' | 'points' | 'baseline'>): number | null =>
  deal.originalPrice == null && !deal.points && deal.baseline ? deal.baseline.price : null;

/**
 * What a screen reader says of a card: all that the card shows. It said the name, the
 * price and the store, so «−44 %», the size, «με Lidl Plus» and «το κιλό» were only
 * for those who see them (a blind tester, r10). `more`: the full card's other lines.
 */
export function spokenCard(
  deal: Pick<DealCard, 'name' | 'title' | 'size' | 'price' | 'originalPrice' | 'percent' | 'sticker' | 'atUsual'>,
  chainName: string,
  more: (string | null | undefined)[] = [],
): string {
  return [
    deal.title || deal.name,
    deal.size,
    deal.originalPrice != null ? `${formatPrice(deal.price)} από ${formatPrice(deal.originalPrice)}` : formatPrice(deal.price),
    // The badge, but in the store's own letters: its capitals have no accents to read by.
    deal.percent ? `έκπτωση ${deal.percent}%` : deal.originalPrice == null && !deal.atUsual ? deal.sticker ?? 'προσφορά' : null,
    chainName,
    ...more,
  ].filter(Boolean).join(', ');
}
