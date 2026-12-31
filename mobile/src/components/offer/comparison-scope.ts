// «Μόνο τα καταστήματά μου» in the comparison (persona test r3: Κατερίνα chose
// ΑΒ + Σκλαβενίτης and still saw My Market, Bazaar and Market In). Owner's rule
// for stores (2026-12-03): mine + ONE «best elsewhere» — the cheapest other
// store, only when it beats every one of mine. The rest stay one tap away.
// Pure, so it is unit-tested.
// lowest: what the store asks at best, taking all of a «2+1» or as a member (Lidl Plus).
export type ScopedRow = { chain: string | null; kind: 'current' | 'offer' | 'shelf'; price: number; lowest?: number };

const payable = <R extends ScopedRow>(rows: R[], ended: boolean): R[] => (ended ? rows.filter((r) => r.kind !== 'current') : rows);

/**
 * What the rows may claim: the cheapest price one can still pay («Φθηνότερα»)
 * and how much this offer saves against the next store («Φθηνότερο εδώ κατά …»),
 * a gift or a members' price there counted in: neither is passed over in silence.
 */
export function claimsOf(rows: ScopedRow[], ended: boolean): { cheapest: number; lead: number } {
  const cheapest = payable(rows, ended)[0]?.price ?? Infinity;
  const others = rows.slice(1).map((r) => Math.min(r.price, r.lowest ?? Infinity));
  const lead = !ended && rows[0]?.kind === 'current' && others.length > 0 ? Math.max(0, Math.min(...others) - rows[0].price) : 0;
  return { cheapest, lead };
}

/**
 * One measure for the whole comparison: «€/κιλό» at one store beside «€/ρολό» at
 * the others compares nothing (toilet paper, Σοφία, 2026-12-31). The measure most
 * rows have stays, a tie goes to the offer on the page; the odd ones say only their price.
 */
export function sameMeasure<R extends { kind: ScopedRow['kind']; unit: { per: string } | null }>(rows: R[]): R[] {
  const count = new Map<string, number>();
  for (const r of rows) if (r.unit) count.set(r.unit.per, (count.get(r.unit.per) ?? 0) + (r.kind === 'current' ? 1.5 : 1));
  if (count.size < 2) return rows;
  const [per] = [...count].reduce((a, b) => (b[1] > a[1] ? b : a));
  return rows.map((r) => (r.unit && r.unit.per !== per ? { ...r, unit: null } : r));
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
