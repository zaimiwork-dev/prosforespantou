// Which offers «Διάλεξε προϊόν» shows for a line the shopper typed («γάλα»).
// Pure, so it is tested without React Native (pick-choices.test.ts).
import type { DealCard } from '@/lib/api';
import { dedupeCards } from '@/lib/lists';
import { sortDeals } from '@/components/search/search-model';

// Enough to choose from, few enough to read (owner 2026-12-09: the list must
// not have so much on it that it confuses people).
export const MAX_CHOICES = 10;

/**
 * The server's full matches (the first `strong` deals) come first, cheapest per
 * kilo / litre first; then the closest of the rest in the server's relevance
 * order. Sorting everything by price put τραχανάς «με γάλα» and soap «γάλα
 * αμυγδάλου» among the milks (preview 2026-12-09). `exact` says whether there
 * was any full match, so the sheet can say so honestly.
 */
export function pickChoices(deals: DealCard[], strong: number | undefined): { deals: DealCard[]; exact: boolean } {
  const n = typeof strong === 'number' && strong > 0 ? strong : 0;
  const head = sortDeals(dedupeCards(deals.slice(0, n)), 'unit');
  const tail = deals.slice(n);
  return { deals: dedupeCards([...head, ...tail]).slice(0, MAX_CHOICES), exact: n > 0 };
}
