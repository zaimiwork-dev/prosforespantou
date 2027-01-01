// «13.154» — dot thousands separator by hand; Intl el-GR coverage on
// Hermes/Android varies by device (same reason as lib/format.ts).
export const formatCount = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** «1 προσφορά», «5 προσφορές». */
export const countOf = (n: number, one: string, many: string) => `${formatCount(n)} ${n === 1 ? one : many}`;

/** How many stores the number beside it comes from: a store between two leaflets
 *  (Discount Markt, 2027-01-01) was counted with 0 offers. All of them when nothing is counted. */
export function storesWithOffers(chains: { id: string; offers: number }[], mine: string[] | null): number {
  const shown = mine ? chains.filter((c) => mine.includes(c.id)) : chains;
  return shown.filter((c) => c.offers > 0).length || (mine ?? chains).length;
}

/** A category's offers, in `stores` only when given (an older server has no count per store). */
export const offersIn = (c: { offers: number; byChain?: Record<string, number> }, stores?: string[]): number =>
  stores && c.byChain ? stores.reduce((n, id) => n + (c.byChain![id] ?? 0), 0) : c.offers;
