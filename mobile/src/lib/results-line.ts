// The line above search results. The server sends the best 60 offers and says
// how many it found: «60 αποτελέσματα» next to a chip that says «Γάλα (92)»
// read as a mistake (three testers, 2026-12-22).
const n = (v: number) => v.toLocaleString('el-GR');

export function resultsLine(o: {
  query: string;
  // Offers on screen, and before the store / department filters.
  shown: number;
  all: number;
  // The server found more than it sent.
  more: boolean;
  // None of them is exactly what was typed.
  related?: boolean;
}): string {
  if (o.shown !== o.all) {
    return o.more
      ? `${n(o.shown)} από τις ${n(o.all)} πιο σχετικές προσφορές για «${o.query}»`
      : `${n(o.shown)} από ${n(o.all)} αποτελέσματα για «${o.query}»`;
  }
  if (o.related) return `${n(o.all)} ${o.all === 1 ? 'σχετική προσφορά' : 'σχετικές προσφορές'}`;
  if (o.more) return `Οι ${n(o.all)} πιο σχετικές προσφορές για «${o.query}»`;
  return `${n(o.all)} ${o.all === 1 ? 'αποτέλεσμα' : 'αποτελέσματα'} για «${o.query}»`;
}

/** The server found more than it sent (never on an older server without `total`). */
export const foundMore = (res: { deals: unknown[]; total?: number }) => typeof res.total === 'number' && res.total > res.deals.length;
