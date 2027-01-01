// «Μόνο τα καταστήματά μου» in the comparison (persona test r3: Κατερίνα chose
// ΑΒ + Σκλαβενίτης and still saw My Market, Bazaar and Market In). Owner's rule
// for stores (2026-12-03): mine + ONE «best elsewhere» — the cheapest other
// store, only when it beats every one of mine. The rest stay one tap away.
// Pure, so it is unit-tested.
// lowest: what the store asks at best, taking all of a «2+1» or as a member (Lidl Plus);
// how: in which of the two ways.
export type ScopedRow = { chain: string | null; kind: 'current' | 'offer' | 'shelf'; price: number; lowest?: number; how?: 'gift' | 'member' };

const atBest = (r: ScopedRow) => Math.min(r.price, r.lowest ?? Infinity);
/** Cheapest first, a gift and a members' price counted in. */
export const byBest = (a: ScopedRow, b: ScopedRow) => atBest(a) - atBest(b) || a.price - b.price;
const CENT = 0.005;

const payable = <R extends ScopedRow>(rows: R[], ended: boolean): R[] => (ended ? rows.filter((r) => r.kind !== 'current') : rows);

/**
 * What the rows may claim: the cheapest price one can still pay («Φθηνότερα»)
 * and how much this offer saves against the next store («Φθηνότερο εδώ κατά …»),
 * a gift or a members' price there counted in: neither is passed over in silence.
 */
export function claimsOf(rows: ScopedRow[], ended: boolean): { cheapest: number; lead: number } {
  const cheapest = Math.min(...payable(rows, ended).map((r) => r.price));
  const here = ended ? undefined : rows.find((r) => r.kind === 'current');
  const others = rows.filter((r) => r !== here).map(atBest);
  const lead = here && others.length > 0 ? Math.max(0, Math.min(...others) - here.price) : 0;
  return { cheapest, lead };
}

/** Two stores or more, one price: «Φθηνότερα» on every row pointed nowhere (persona test r11, Θανάσης). */
export const SAME_PRICE = 'Ίδια τιμή';
export const sameEverywhere = (rows: { price: number; lowest?: number }[]): boolean =>
  rows.length > 1 && rows.every((r) => r.lowest == null && Math.abs(r.price - rows[0].price) < CENT);

/**
 * The word on a row, or null. Green Cola, 2027-01-01: one bottle at 1,54 € said
 * «Φθηνότερα» beside two for 1,56 € at the next store (persona test r10). The store
 * that is cheapest with its gift or its card says so; the cheapest for one piece says that.
 */
export function cheapestWord(row: ScopedRow, rows: ScopedRow[], ended: boolean): string | null {
  const can = payable(rows, ended);
  if (!can.includes(row)) return null;
  if (sameEverywhere(can)) return SAME_PRICE;
  const best = Math.min(...can.map(atBest));
  if (atBest(row) - best < CENT) return row.price - best < CENT ? 'Φθηνότερα' : row.how === 'member' ? 'Φθηνότερα με την κάρτα' : 'Φθηνότερα με το δώρο';
  if (row.price - Math.min(...can.map((r) => r.price)) >= CENT) return null;
  return can.some((r) => r.how === 'gift' && atBest(r) < row.price - CENT) ? 'Φθηνότερα για ένα' : 'Φθηνότερα χωρίς κάρτα';
}

/** «+0,20 €»: how much more than the cheapest of its own kind, one piece or with a gift. */
export function behind(row: ScopedRow, rows: ScopedRow[], ended: boolean): number {
  const can = payable(rows, ended);
  const gifts = can.filter((r) => r.how === 'gift');
  return row.how === 'gift' ? atBest(row) - Math.min(...gifts.map(atBest)) : row.price - Math.min(...can.map((r) => r.price));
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
  const bestOwn = Math.min(...payable(own, ended).map(atBest));
  const shown = other && atBest(other) < bestOwn - 0.004 ? rows.filter((r) => isMine(r) || r === other) : own;
  return { shown, hidden: rows.length - shown.length };
}
