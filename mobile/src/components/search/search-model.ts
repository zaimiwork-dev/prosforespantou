// Pure logic of the search screen: facets counted from the results themselves,
// the sort pill, and splitting a suggestion into plain / bold parts. Kept out of
// the screen so it can be unit-tested (no react-native in here).
import type { DealCard } from '@/lib/api';
import { usualPriceOf } from '@/components/deal-card-model';

export type SortKey = 'relevance' | 'price' | 'unit' | 'discount';

export const SORT_LABELS: Record<SortKey, string> = {
  relevance: 'Πιο σχετικά',
  // The pack price. Not «Φθηνότερο»: next to «Φθηνότερο ανά κιλό» it read as
  // per kilo too, and 4,25 € capsules before a 22,66 €/κιλό bag looked
  // unsorted (persona round 8, Νίκος). Skroutz's word for it.
  price: 'Χαμηλότερη τιμή',
  unit: 'Φθηνότερο ανά κιλό, λίτρο ή τεμάχιο',
  // As in the Προσφορές tab (round 2: a tester missed it in search).
  discount: 'Μεγαλύτερη έκπτωση',
};
// The orders only the Προσφορές tab has; a word typed there keeps the one chosen.
export type AnySort = SortKey | 'price_desc' | 'expiring';
export const SORT_ORDER: SortKey[] = ['relevance', 'price', 'unit', 'discount'];
export const nextSort = (s: SortKey): SortKey => SORT_ORDER[(SORT_ORDER.indexOf(s) + 1) % SORT_ORDER.length];

export type Facet = { id: string; count: number };

// Biggest first; ties keep the order they first appear in (the server's relevance).
function countBy(deals: DealCard[], pick: (d: DealCard) => string | null | undefined): Facet[] {
  const counts = new Map<string, number>();
  for (const d of deals) {
    const id = pick(d);
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts.entries()].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count);
}

export const chainFacets = (deals: DealCard[]): Facet[] => countBy(deals, (d) => d.chain);

// «Άλλο» is not a place to browse; never offer it as a narrowing chip.
export const departmentFacets = (deals: DealCard[], max = 4): Facet[] =>
  countBy(deals, (d) => (d.category && d.category !== 'Άλλο' ? d.category : null)).slice(0, max);

// Nappy size from the name («Pampers Active Baby Νο5 (11-16kg)», «Pants No 4+»):
// «pampers» brought 60 results with size 1 first and no way to pick size 5
// (persona test r3, a father of a 10-month-old). null when not a nappy or no size.
const NAPPY = /παν(α|εσ|ακ)|pants|βρακακ|pampers|babylino|huggies|libero/;
const NAPPY_SIZE = /(?:^|[^a-zα-ω0-9])(?:no|νο|n°|nr|size|μεγεθοσ)\.?\s*([1-8])(\+?)(?![0-9])/;
export function nappySize(name: string | null | undefined): string | null {
  if (!name) return null;
  const n = name.toLowerCase().replace(/ς/g, 'σ').normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (!NAPPY.test(n)) return null;
  const m = n.match(NAPPY_SIZE);
  return m ? `Νο ${m[1]}${m[2]}` : null;
}

// Size chips only when the results really are nappies of several sizes.
export function sizeFacets(deals: DealCard[]): Facet[] {
  const f = countBy(deals, (d) => nappySize(d.name));
  const sized = f.reduce((a, x) => a + x.count, 0);
  // Only when the results really are nappies (a baby-milk search showed Νο 3–7).
  if (f.length < 2 || sized < 3 || sized < deals.length * 0.4) return [];
  return f.sort((a, b) => a.id.localeCompare(b.id, 'el', { numeric: true }));
}

export type Selection = { chains: string[]; categories: string[]; sizes?: string[] };
export const NO_SELECTION: Selection = { chains: [], categories: [], sizes: [] };
export const hasSelection = (s: Selection) => s.chains.length > 0 || s.categories.length > 0 || (s.sizes?.length ?? 0) > 0;

export function toggle(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

// Within one group the choices add up (AB or Lidl); the two groups narrow each other.
export function applyFacets(deals: DealCard[], s: Selection): DealCard[] {
  if (!hasSelection(s)) return deals;
  return deals.filter(
    (d) =>
      (s.chains.length === 0 || (d.chain != null && s.chains.includes(d.chain))) &&
      (s.categories.length === 0 || s.categories.includes(d.category)) &&
      (!s.sizes || s.sizes.length === 0 || s.sizes.includes(nappySize(d.name) ?? '')),
  );
}

// The unit most of the results share: €/κιλό or €/λίτρο for food, €/ρολό for
// toilet paper, €/μεζούρα for detergent, €/τεμ. for nappies (round 5: toilet
// paper and detergent were sorted per kilo, or last). κιλό and λίτρο count as
// one family; the other units follow, each cheapest first, and rows with no unit
// price go last (the same rule as lib/unit-sort on the server).
const family = (per: string) => (per === 'κιλό' || per === 'λίτρο' ? 'kl' : per);
function unitKey(deals: DealCard[]): (d: DealCard) => number | null {
  const counts = new Map<string, number>();
  for (const d of deals) if (d.unit) counts.set(family(d.unit.per), (counts.get(family(d.unit.per)) ?? 0) + 1);
  const place = new Map([...counts.entries()].sort((a, b) => b[1] - a[1]).map(([per], i) => [per, i]));
  return (d) => (d.unit && Number.isFinite(d.unit.value) ? place.get(family(d.unit.per))! * 1e6 + d.unit.value : null);
}

// Stable: equal keys keep the server's order. Returns a new array.
// strong: the ids the server called full matches. A price sort orders those
// first and the also-found after (persona test r2: «φετα» by €/κιλό put pies
// on top, «μπύρα» by €/λίτρο put 0% beers on top).
// Two parts at most: the full matches, then «Σχετικά» — the also-found and,
// unless the results are mostly pet food, pet food («μοσχαρι» by €/κιλό put
// dog and cat food first, persona round 4). Each part is sorted on its own,
// so the screen puts a heading where the prices start again (owner
// 2026-12-16: low → high «does not really work well»: «γάλα» climbed to
// 7,00 € and dropped back to 0,66 € with nothing to say why).
function relatedTest(deals: DealCard[], strong?: Set<string> | null): (d: DealCard) => boolean {
  const pets = deals.filter((d) => d.category === 'Είδη Κατοικιδίων').length;
  const petLast = pets > 0 && pets < deals.length / 2;
  return (d) => (!!strong && strong.size > 0 && !strong.has(d.id)) || (petLast && d.category === 'Είδη Κατοικιδίων');
}

/** Where «Σχετικά» starts in a sorted list, or null when it is one part. */
export function relatedFrom(sorted: DealCard[], sort: AnySort, strong?: Set<string> | null): number | null {
  if (sort === 'relevance') return null;
  const related = relatedTest(sorted, strong);
  const at = sorted.findIndex(related);
  return at > 0 ? at : null;
}

export function sortDeals(deals: DealCard[], sort: AnySort, strong?: Set<string> | null): DealCard[] {
  if (sort === 'relevance') return deals;
  const related = relatedTest(deals, strong);
  const tier = (d: DealCard) => (related(d) ? 1 : 0);
  // The saving the card prints (published was-price, else the «κανονικά ~»
  // baseline), biggest first — so the key is negated.
  const saving = (d: DealCard) => {
    // A points offer is AT the regular price, and its card shows no «συνήθως».
    const p = d.percent ?? (usualPriceOf(d) !== null ? d.baseline?.percent : null) ?? null;
    return p && p > 0 ? -p : null;
  };
  const perUnit = unitKey(deals);
  const key = (d: DealCard): number | null =>
    sort === 'price' ? d.price
      : sort === 'price_desc' ? -d.price
        : sort === 'discount' ? saving(d)
          : sort === 'expiring' ? (d.datesFromSource ? Date.parse(d.validUntil) : null)
            : perUnit(d);
  const keyed = deals.map((d, i) => ({ d, i, k: key(d) }));
  keyed.sort((a, b) => {
    const t = tier(a.d) - tier(b.d);
    if (t !== 0) return t;
    if (a.k === null && b.k === null) return a.i - b.i;
    if (a.k === null) return 1;
    if (b.k === null) return -1;
    return a.k - b.k || a.i - b.i;
  });
  return keyed.map((x) => x.d);
}

// ---- highlight ----

// One character at a time so indexes of the folded text map straight back to the
// original (NFD would change lengths): lower case, final sigma → σ, accents off.
function fold(ch: string): string {
  return ch.toLowerCase().replace(/ς/g, 'σ').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export type Part = { text: string; bold: boolean };

// «Nescafe Classic», typed «nesc» → [«Nesc» bold][«afe Classic»]. The typed text
// is found at the start of the phrase or of a later word, ignoring accents and
// final sigma. No match (e.g. a greeklish query) → one plain part.
export function splitHighlight(text: string, typed: string): Part[] {
  const q = [...typed.trim()].map(fold).join('').replace(/\s+/g, ' ');
  if (q.length === 0) return [{ text, bold: false }];

  const chars = [...text];
  let folded = '';
  const start: number[] = []; // start[k] = index in `chars` of the char that produced folded[k]
  chars.forEach((c, i) => {
    const f = fold(c);
    for (let j = 0; j < f.length; j++) {
      folded += f[j];
      start.push(i);
    }
  });

  let at = -1;
  for (let k = folded.indexOf(q); k !== -1; k = folded.indexOf(q, k + 1)) {
    if (k === 0 || folded[k - 1] === ' ') {
      at = k;
      break;
    }
  }
  if (at === -1) return [{ text, bold: false }];

  const from = start[at];
  const last = start[at + q.length - 1];
  const to = last + 1;
  const parts: Part[] = [];
  const slice = (a: number, b: number) => chars.slice(a, b).join('');
  if (from > 0) parts.push({ text: slice(0, from), bold: false });
  parts.push({ text: slice(from, to), bold: true });
  if (to < chars.length) parts.push({ text: slice(to, chars.length), bold: false });
  return parts;
}

/**
 * The products themselves come along when no offer IS the thing. `have`: the
 * words their rows are already here for. Also asked after a «Τι είδους;» tap: it
 * cancels the first ask, and «Φέρνουμε τις κανονικές τιμές…» then never ended.
 */
export const wantsCatalog = (found: number, strong: number | undefined, q: string, have: string): boolean =>
  (found === 0 || strong === 0) && have !== q;
