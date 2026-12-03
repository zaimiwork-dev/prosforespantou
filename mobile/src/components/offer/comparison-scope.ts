// «Μόνο τα καταστήματά μου» in the comparison (persona test r3: Κατερίνα chose
// ΑΒ + Σκλαβενίτης and still saw My Market, Bazaar and Market In). Owner's rule
// for stores (2026-12-03): mine + ONE «best elsewhere» — the cheapest other
// store, only when it beats every one of mine. The rest stay one tap away.
// Pure, so it is unit-tested.
export type ScopedRow = { chain: string | null; kind: 'current' | 'offer' | 'shelf'; price: number };

export function scopeComparison<R extends ScopedRow>(
  rows: R[], // cheapest first
  mine: string[] | null,
  showAll: boolean,
): { shown: R[]; hidden: number } {
  if (showAll || !mine || mine.length === 0) return { shown: rows, hidden: 0 };
  const isMine = (r: R) => r.kind === 'current' || (r.chain != null && mine.includes(r.chain));
  const own = rows.filter(isMine);
  const other = rows.find((r) => !isMine(r));
  const bestOwn = Math.min(...own.map((r) => r.price));
  const shown = other && other.price < bestOwn - 0.004 ? rows.filter((r) => isMine(r) || r === other) : own;
  return { shown, hidden: rows.length - shown.length };
}
