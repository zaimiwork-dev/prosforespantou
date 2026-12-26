// List post-processing shared with the website (src/lib): the site runs
// these in the browser over the rows it has loaded, so the app does the same
// over its accumulated cards — same order, same duplicates removed.
import { dedupeDeals } from '@shared/dedupe-deals';
import { interleaveByCategory } from '@shared/interleave-deals';
import { spreadFamilies } from '@shared/deal-family';
import type { DealCard } from './api';

// The shared helpers speak the database field names; the card uses shorter
// ones. Wrap, process, unwrap — the card objects themselves pass through (the
// same objects: a copy per page would draw every card on screen again).
type Wrapped = DealCard & { productName: string; supermarket: string | null; discountedPrice: number; card: DealCard };
const wrap = (c: DealCard): Wrapped => ({ ...c, productName: c.name, supermarket: c.chain, discountedPrice: c.price, card: c });
const unwrap = (w: Wrapped): DealCard => w.card;

export function dedupeCards(cards: DealCard[]): DealCard[] {
  return dedupeDeals(cards.map(wrap)).map(unwrap);
}

// The website's offers page (DealsClient): with the default «hot» sort the
// accumulated list rotates across departments so none floods the first
// screen, then same-brand rows are spaced out — every row is kept. Any other
// sort shows exactly what was asked for, de-duplicated only.
export function arrangeDeals(cards: DealCard[], sort: string): DealCard[] {
  const deduped = dedupeDeals(cards.map(wrap));
  const arranged = sort === 'hot' ? spreadFamilies(interleaveByCategory(deduped) as Wrapped[]) : deduped;
  return arranged.map(unwrap);
}
