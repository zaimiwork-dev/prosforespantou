// «Μόνο τα καταστήματά μου» in the comparison (persona test r3: Κατερίνα chose
// ΑΒ + Σκλαβενίτης and still saw My Market, Bazaar and Market In). Owner's rule
// for stores (2026-12-03): mine + ONE «best elsewhere» — the cheapest other
// store, only when it beats every one of mine. The rest stay one tap away.
// Pure, so it is unit-tested.
export type ScopedRow = { chain: string | null; kind: 'current' | 'offer' | 'shelf'; price: number };

const payable = <R extends ScopedRow>(rows: R[], ended: boolean): R[] => (ended ? rows.filter((r) => r.kind !== 'current') : rows);

/**
 * What the rows may claim: the cheapest price one can still pay («Φθηνότερα»)
 * and how much this offer saves against the next store («Φθηνότερο εδώ κατά …»).
 */
export function claimsOf(rows: ScopedRow[], ended: boolean): { cheapest: number; lead: number } {
  const cheapest = payable(rows, ended)[0]?.price ?? Infinity;
  const lead = !ended && rows[0]?.kind === 'current' && rows.length > 1 ? rows[1].price - rows[0].price : 0;
  return { cheapest, lead };
}

export function scopeComparison<R extends ScopedRow>(
  rows: R[], // cheapest first
  mine: string[] | null,
  showAll: boolean,
  ended = false, // the offer on the page has ended: nobody can pay its price
): { shown: R[]; hidden: number } {
  if (showAll || !mine || mine.length === 0) return { shown: rows, hidden: 0 };
  const isMine = (r: R) => r.kind === 'current' || (r.chain != null && mine.includes(r.chain));
  const own = rows.filter(isMine);
  const other = rows.find((r) => !isMine(r));
  const bestOwn = Math.min(...payable(own, ended).map((r) => r.price));
  const shown = other && other.price < bestOwn - 0.004 ? rows.filter((r) => isMine(r) || r === other) : own;
  return { shown, hidden: rows.length - shown.length };
}
