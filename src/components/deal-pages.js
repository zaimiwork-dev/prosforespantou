// The order of the /deals list, one page of rows at a time.
//
// The default view mixes departments and brands. That was done over all rows at
// once on every draw, so each new page moved cards the shopper was already looking
// at (until 2026-12-25). What is on the screen keeps its place; only the rows that
// arrive are mixed, and go under it.
import { dedupeDeals } from '@/lib/dedupe-deals';
import { interleaveByCategory } from '@/lib/interleave-deals';
import { spreadFamilies } from '@/lib/deal-family';

export function appendPage(shown, page, mix) {
  const all = dedupeDeals([...shown, ...page]);
  if (!mix) return all;
  return [...all.slice(0, shown.length), ...spreadFamilies(interleaveByCategory(all.slice(shown.length)))];
}
