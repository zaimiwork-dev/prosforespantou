// How a search widens until it finds something, shared by the offers (actions/search-deals) and the
// whole catalogue (lib/catalog-search) so the two never disagree (2027-01-01):
//   1. the words typed; or, when they are everyday ones, the pack's words first («χάπια πλυντηρίου»
//      → «ταμπλέτες πλυντηρίου», lib/everyday-words);
//   2. little found: the spelling corrected against today's offers (lib/search-query);
//   3. nothing found that is the thing: without what it is for («κιμάς για μπιφτέκια» → «κιμάς»).
// What comes after that, when no product has all the words, is looserQuery below.
import { asOnThePack } from './everyday-words.ts';
import { correctQuery, parseQuery, queryText, type ParsedQuery } from './search-query.ts';
import { isStrongMatch, normalizeSearchText, rankSearchScored, searchIntentDepartment, softened, type SearchableDeal } from './search-rank.ts';

/** Fewer results than this and the next spelling is tried too. */
export const FEW = 8;

export async function widening<T>(typed: string, o: {
  run: (query: string, parsed: ParsedQuery) => Promise<T[]>;
  idOf: (row: T) => string;
  asDeal: (row: T) => SearchableDeal;
  vocabulary: () => Promise<Map<string, number>>;
  /** Which of these words the names of the catalogue have (spelled right, on offer or not). */
  known: (words: string[]) => Promise<Set<string>>;
}): Promise<{ rows: T[]; queries: string[] }> {
  const asTyped = parseQuery(typed);
  const pack = asTyped.words.length > 0 ? asOnThePack(asTyped.raw) : null;
  // The typed one stays first: the free-from rule is read from what the person wrote.
  const queries = [typed];
  const rows = new Map<string, T>();
  const add = async (query: string, parsed: ParsedQuery) => {
    if (!queries.includes(query)) queries.push(query);
    for (const r of await o.run(query, parsed)) if (!rows.has(o.idOf(r))) rows.set(o.idOf(r), r);
  };
  if (pack) await add(pack, parseQuery(pack));
  if (rows.size < FEW) await add(typed, asTyped);
  let last = pack ? parseQuery(pack) : asTyped;
  // «απορυπαντικό ρούχων»: two offers spell it so, and 300 more have only «ρούχων»: still little found.
  const little = () => rows.size < FEW || (last.words.length > 1 && strongOnes([...rows.values()].map(o.asDeal), queries) < FEW);
  if (last.words.length > 0 && little()) {
    const fixed = correctQuery(last, await o.vocabulary(), rows.size === 0, await o.known(last.words.map((w) => w.text)));
    if (fixed) {
      const parsed = parseQuery(fixed);
      await add(fixed, parsed);
      if (rows.size > 0) last = parsed;
    }
  }
  const plain = softened(last);
  if (plain && !foundIt([...rows.values()].map(o.asDeal), queries)) {
    await add(plain, parseQuery(plain));
    if (rows.size === 0) {
      const bare = parseQuery(plain);
      const fixed = correctQuery(bare, await o.vocabulary(), true, await o.known(bare.words.map((w) => w.text)));
      if (fixed) await add(fixed, parseQuery(fixed));
    }
  }
  return { rows: [...rows.values()], queries };
}

/** One of them IS what was asked for, not only near it. */
export const foundIt = (rows: SearchableDeal[], queries: string[]): boolean => strongOnes(rows, queries) > 0;

function strongOnes(rows: SearchableDeal[], queries: string[]): number {
  const ranked = rankSearchScored(queries, rows);
  return ranked.filter((r) => isStrongMatch(r.score, ranked[0].score, r.plain)).length;
}

/**
 * No product has all the words («σαρδέλα κονσέρβα»: no tin says «κονσέρβα»): the words to look for
 * instead, or null. Of the combinations some product does have, the most telling one — the rarer the
 * word the more it says, and a word that names a thing («σαρδέλα») says more than one that describes.
 * The screens say that this is not what was typed. `has`: each product's match for one word.
 * `fewer`: some product has them all and still is not the thing; leave at least one word out.
 */
export function looserQuery<R>(typed: string, products: R[], has: (row: R, variants: string[]) => boolean, vocabulary: Map<string, number>, fewer = false, known?: Set<string>): string | null {
  const raw = parseQuery(typed);
  const pack = raw.words.length > 0 ? asOnThePack(raw.raw) : null;
  let p = pack ? parseQuery(pack) : raw;
  const fixed = correctQuery(p, vocabulary, true, known);
  if (fixed) p = parseQuery(fixed);
  const words = p.words.slice(0, 8);
  if (words.length === 0 || (words.length === 1 && !fixed && !pack)) return null;
  const seen = new Map<number, number>();
  const count = words.map(() => 0);
  for (const row of products) {
    let mask = 0;
    for (let i = 0; i < words.length; i++) if (has(row, words[i].variants)) { mask |= 1 << i; count[i]++; }
    if (mask) seen.set(mask, (seen.get(mask) ?? 0) + 1);
  }
  const weight = words.map((w, i) => (count[i] === 0 ? 0 : Math.log(products.length / count[i]) + (searchIntentDepartment(w.text, w.variants) !== 'Άλλο' ? THING : 0) - (w.soft ? THING : 0)));
  let best: { mask: number; score: number } | null = null;
  for (const mask of seen.keys()) {
    if (fewer && mask === (1 << words.length) - 1) continue;
    const score = weight.reduce((sum, w, i) => sum + (mask & (1 << i) ? w : 0), 0);
    if (!best || score > best.score) best = { mask, score };
  }
  return best ? queryText(words.filter((_, i) => best.mask & (1 << i)).map((w) => w.text), p.numbers) : null;
}
const THING = 4;

/** Which of the words (as typed, normalized) stand whole in at least `least` of the names; «γαύρο» as «γαύρος». */
export function namedIn(words: string[], rows: { name: string }[], least = 3): Set<string> {
  const out = new Set<string>();
  for (const w of new Set(words)) {
    const whole = new RegExp(`(^|[^a-zα-ω])${w.replace(/[^a-zα-ω0-9]/g, '.')}[σν]?([^a-zα-ω]|$)`);
    let n = 0;
    for (const r of rows) if (r.name.includes(w) && whole.test(r.name) && ++n >= least) { out.add(w); break; }
  }
  return out;
}

/** Those words as the person wrote them, for the screen: «σαρδελα» → «σαρδέλα». */
export function asWritten(typed: string, instead: string): string {
  const own = new Map(typed.split(/[\s,;:/()+]+/).filter(Boolean).map((w) => [normalizeSearchText(w), w]));
  return instead.split(' ').map((w) => own.get(w) ?? w.replace(/σ$/, 'ς')).join(' ');
}
