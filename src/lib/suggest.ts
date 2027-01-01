// Search suggestions («πληκτρολογείς γαλ → γάλα, Γάλα ΔΕΛΤΑ, σε Γαλακτοκομικά»).
//
// Why a prebuilt index: a suggestion is asked after nearly every keystroke, so
// it must never touch the database. buildSuggestIndex() turns the names of the
// active offers into a few thousand phrases with counts ONCE (cached 5 min by
// get-suggest-index.ts); suggest() then only scans that list.
//
// What becomes a phrase: every word of a name (unigrams, e.g. «Γάλα»), and the
// first two/three words of a name (brand-first or noun-first, e.g. «Nescafe
// Classic», «Γάλα ΔΕΛΤΑ Φρέσκο»), plus the words of the department names. Words
// with digits, sizes, units and filler («με», «και», «τεμ») never become
// phrases; neither do the chains' abbreviations («ΖΥΜ.», a capitals-only «ΣΑΜΠ»)
// or words mixing Greek and Latin letters. The list is capped (MAX_TERMS,
// most-offered first) so the cached entry stays small whatever the catalogue
// grows to.
//
// Counts are offers, not searches, so suggest() corrects two things a Greek
// reader notices at once: a base word goes before a more common form that only
// extends it («Γάλα» before «Γάλακτος»), and a noun is listed in one case
// («Κοτόπουλο», not also «Κοτόπουλου»). Measured on the live catalogue 11-13.
//
// Pure + strip-safe (no enums/decorators): imported by a server action and by
// vitest; the only dependencies are the search normaliser and the categorizer
// so matching agrees with the search itself (accents, final sigma, greeklish).

import { brandsStarting } from './brands-by-ear.ts';
import { expandSearch, normalizeSearchText } from './search-rank.ts';
import { DEPARTMENTS } from './categories.ts';
import { typeOf } from './search-facets.ts';
import { greekSoundKey } from './search-query.ts';

export const MAX_TERMS = 6000;
// Like Google: a few good completions, not a list (owner 2026-12-14: 3–4).
export const MAX_SUGGESTED_TERMS = 4;
// A past search counts once enough different people made it (sessions, not
// repeats); a single word from the catalogue needs this many offers to be
// worth saying, a phrase fewer.
export const MIN_SEARCH_SESSIONS = 2;
export const MIN_WORD_OFFERS = 5;
export const MIN_PHRASE_OFFERS = 3;
export const MIN_TYPE_OFFERS = 2;
const MAX_SEARCH_WORDS = 3;
const MAX_SEARCH_LEN = 28;
// Words that are never a completion: «καφέ» the colour (the drink is «καφές»).
const COLOUR_WORDS = new Set(['καφε', 'καφε-']);

// «What kind?» completions: the phrase a shopper would say, the word a tap
// searches, and the browse-tree type it narrows to (lib/browse-tree leaves).
// They are offered only while that type has offers (index.types).
// Cheap pre-check before placing a name in the browse tree (~0.1 ms each, 13k
// offers): only names that can be coffee, milk or cheese are placed.
const KIND_WORDS = /καφ|coffee|espresso|nescaf|γαλ|γάλ|milk|τυρ|φετ|φέτ|κασ[εέ]ρ|γραβι|cheese|ροφημ|ρόφημ/i;

const TYPE_PHRASES: { text: string; q: string; type: string }[] = [
  { text: 'Καφές ελληνικός', q: 'καφές', type: 'drinks/coffee/greek' },
  { text: 'Καφές φίλτρου', q: 'καφές', type: 'drinks/coffee/filter' },
  { text: 'Καφές στιγμιαίος', q: 'καφές', type: 'drinks/coffee/instant' },
  { text: 'Καφές espresso', q: 'καφές', type: 'drinks/coffee/espresso' },
  { text: 'Καφές cappuccino', q: 'καφές', type: 'drinks/coffee/cappuccino' },
  { text: 'Γάλα φρέσκο', q: 'γάλα', type: 'dairy/milk/fresh' },
  { text: 'Γάλα υψηλής παστερίωσης', q: 'γάλα', type: 'dairy/milk/uht' },
  { text: 'Γάλα εβαπορέ', q: 'γάλα', type: 'dairy/milk/evaporated' },
  { text: 'Γάλα χωρίς λακτόζη', q: 'γάλα', type: 'dairy/milk/lactosefree' },
  { text: 'Γάλα κατσικίσιο', q: 'γάλα', type: 'dairy/milk/goat' },
  { text: 'Γάλα σοκολατούχο', q: 'γάλα', type: 'dairy/milk/chocolate' },
  { text: 'Φέτα', q: 'φέτα', type: 'cheese/white/feta' },
  { text: 'Κασέρι', q: 'κασέρι', type: 'cheese/yellow/kasseri' },
  { text: 'Γραβιέρα', q: 'γραβιέρα', type: 'cheese/yellow/graviera' },
  { text: 'Τυρί φέτα', q: 'τυρί', type: 'cheese/white/feta' },
  { text: 'Τυρί κασέρι', q: 'τυρί', type: 'cheese/yellow/kasseri' },
  { text: 'Τυρί γραβιέρα', q: 'τυρί', type: 'cheese/yellow/graviera' },
  { text: 'Τυρί τριμμένο', q: 'τυρί', type: 'cheese/yellow/grated' },
  { text: 'Τυρί κρέμα', q: 'τυρί', type: 'cheese/spread' },
  { text: 'Τυρί light', q: 'τυρί', type: 'cheese/yellow/light' },
  { text: 'Τυρί σε φέτες', q: 'τυρί', type: 'cheese/yellow/sliced' },
];
export const MAX_SUGGESTED_DEPARTMENTS = 3;
// A capitals-only word of at most this many letters is a truncation when a
// longer word starting with it is this many times more common.
const TRUNCATION_MAX_LEN = 5;
const TRUNCATION_RATIO = 5;
// «Γάλα» (123 offers) goes before «Γάλακτος» (175): a word the other merely
// extends — by an ending, not by another word («Πάνα» / «Πανάρισμα») — comes
// first while it is at least a quarter as common.
const BASE_FIRST_RATIO = 4;
const BASE_FIRST_MAX_EXTRA = 4;
const BASE_FIRST_WINDOW = 60;
// A phrase «lives in» a department only when most of its offers are there.
// «Φέτα» is in frozen pies, sauces and fish fillets as much as in cheese:
// naming one aisle for it would be a guess.
const DEPARTMENT_SHARE_MIN = 0.6;

// [display text, offers containing it, index into SuggestIndex.departments of
// the department at least DEPARTMENT_SHARE_MIN of those offers are in (-1 = none)]
export type SuggestTerm = [string, number, number];

export type SuggestIndex = {
  departments: { id: string; label: string; count: number }[];
  terms: SuggestTerm[];
  // What real people searched (and found something for): [text, distinct
  // sessions]. Absent in an index cached before 2026-12-14.
  searches?: [string, number][];
  // Offers per «what kind?» key of the browse tree (lib/search-facets):
  // «drinks/coffee/greek» → 24. Gates the type completions below.
  types?: Record<string, number>;
};

// text: what the row says. q (+ type): what a tap searches — «καφές ελληνικός»
// searches «καφές» narrowed to the type «drinks/coffee/greek». Without q the
// text itself is searched.
export type SuggestedTerm = { text: string; count: number; q?: string; type?: string };

export type SuggestResult = {
  query: string;
  terms: SuggestedTerm[];
  categories: { id: string; label: string; count: number }[];
};

type Row = { productName?: string | null; category?: string | null };
type SearchRow = { query: string; sessions: number };

const OTHER = 'Άλλο';
const DEPT_SET = new Set<string>(DEPARTMENTS);

// Words that are never worth suggesting on their own or at the end of a phrase.
const STOP = new Set(
  [
    'με', 'και', 'για', 'απο', 'του', 'της', 'των', 'στο', 'στη', 'την', 'τον', 'ενα', 'μια', 'σε', 'το', 'τα', 'η', 'ο', 'οι',
    'τεμ', 'τεμαχια', 'τεμαχιο', 'pcs', 'ml', 'gr', 'kg', 'lt', 'cl', 'γρ', 'κιλο', 'λιτρο', 'ειδη', 'ειδων', 'πακετο', 'συσκ',
    'the', 'and', 'of', 'with', 'new', 'νεο', 'νεα',
  ].map(normalizeSearchText),
);

const WORD_RE = /^[\p{L}][\p{L}'’-]*$/u;
const CLEAN_EDGE_RE = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;
const LEAD_EDGE_RE = /^[^\p{L}\p{N}]+/u;
// «ΖΥΜ.», «ΣΑΜΠ.», «ΕΠΙΚ.»: a chain's abbreviation, not a word to suggest.
const ABBREV_RE = /\p{L}\.$/u;

function wordsOf(name: string): string[] {
  // Tokens that are not plain words (sizes, prices, «3x500γρ», «&») end the
  // phrase-able prefix but are skipped for unigrams — see buildSuggestIndex.
  // An abbreviation keeps its dot so it is treated the same way.
  return name
    .split(/\s+/)
    .map((t) => (ABBREV_RE.test(t) ? t.replace(LEAD_EDGE_RE, '') : t.replace(CLEAN_EDGE_RE, '')))
    .filter(Boolean);
}

const isShouted = (raw: string) => raw === raw.toUpperCase() && raw !== raw.toLowerCase();

// Greek and Latin letters in one word are a data-entry slip («Σαμπoyan», «ΧΧL»
// typed with Greek Χ): the right spelling exists as its own phrase.
const GREEK_RE = /\p{Script=Greek}/u;
const LATIN_RE = /\p{Script=Latin}/u;
const isPlainWord = (t: string) => WORD_RE.test(t) && !(GREEK_RE.test(t) && LATIN_RE.test(t));

// ALL-CAPS names are shouted by the chains; show «Κουβερτούρα» not «ΚΟΥΒΕΡΤΟΥΡΑ».
// (Accents are lost in caps; a mixed-case spelling seen elsewhere wins, see quality.)
function tidy(phrase: string): string {
  return phrase
    .split(' ')
    .map((w) => {
      const letters = w.replace(/[^\p{L}]/gu, '');
      if (letters.length > 3 && w === w.toUpperCase() && w !== w.toLowerCase()) {
        return w.charAt(0) + w.slice(1).toLowerCase();
      }
      return w;
    })
    .join(' ');
}

// Higher = a nicer spelling to show for the same normalised phrase.
function quality(raw: string): number {
  const shouted = isShouted(raw);
  const accented = raw !== normalizeSearchText(raw) && /[άέήίόύώϊϋΐΰ]/i.test(raw) ? 1 : 0;
  return (shouted ? 0 : 2) + accented;
}

type Acc = { count: number; forms: Map<string, number>; depts: Map<number, number> };

function bump(map: Map<string, Acc>, key: string, raw: string, dept: number, by = 1) {
  let a = map.get(key);
  if (!a) {
    a = { count: 0, forms: new Map(), depts: new Map() };
    map.set(key, a);
  }
  a.count += by;
  a.forms.set(raw, (a.forms.get(raw) ?? 0) + by);
  if (dept >= 0) a.depts.set(dept, (a.depts.get(dept) ?? 0) + by);
}

export function buildSuggestIndex(rows: Row[], labels: Record<string, string> = {}, searchRows: SearchRow[] = []): SuggestIndex {
  const deptIds = DEPARTMENTS.filter((d) => d !== OTHER);
  const deptIndex = new Map<string, number>(deptIds.map((d, i) => [d, i]));
  const deptCount = deptIds.map(() => 0);
  const acc = new Map<string, Acc>();
  const types: Record<string, number> = {};
  const typeKeys = new Set(TYPE_PHRASES.map((t) => t.type));

  for (const row of rows) {
    const name = (row.productName ?? '').trim();
    if (!name) continue;
    // Only the kinds a completion can name are counted (and only products of
    // those groups are placed: the placement is the dearer part of this loop).
    const kind = KIND_WORDS.test(name) ? typeOf({ productName: name, category: row.category, ptype: null }) : null;
    if (kind && typeKeys.has(kind.key)) types[kind.key] = (types[kind.key] ?? 0) + 1;
    const cat = row.category && DEPT_SET.has(row.category) ? row.category : OTHER;
    const dept = deptIndex.get(cat) ?? -1;
    if (dept >= 0) deptCount[dept]++;

    const tokens = wordsOf(name);
    const seen = new Set<string>(); // an offer counts once per phrase

    // Unigrams: every plain word of at least 3 letters.
    for (const t of tokens) {
      if (!isPlainWord(t) || t.length < 3) continue;
      const key = normalizeSearchText(t);
      if (STOP.has(key) || seen.has(key)) continue;
      seen.add(key);
      bump(acc, key, t, dept);
    }

    // Leading phrases: the first 2 and 3 words, as long as they are plain words.
    const lead: string[] = [];
    for (const t of tokens) {
      if (!isPlainWord(t)) break;
      lead.push(t);
      if (lead.length === 3) break;
    }
    for (let n = 2; n <= lead.length; n++) {
      const parts = lead.slice(0, n);
      const lastKey = normalizeSearchText(parts[n - 1]);
      if (STOP.has(lastKey) || parts[n - 1].length < 2) continue;
      const raw = parts.join(' ');
      const key = normalizeSearchText(raw);
      if (seen.has(key)) continue;
      seen.add(key);
      bump(acc, key, raw, dept);
    }
  }

  // Department words (so «τυρ» offers «Τυριά» even when no name starts with it).
  // They add one to the count, not the department's size: a word like
  // «Φροντίδα» must not outrank the products people actually look for. Their
  // own spelling (with accents) wins over a shouted spelling from a name.
  deptIds.forEach((id, i) => {
    if (!deptCount[i]) return;
    for (const w of id.split(/\s+/)) {
      const clean = w.replace(CLEAN_EDGE_RE, '');
      const key = normalizeSearchText(clean);
      if (clean.length < 4 || STOP.has(key)) continue;
      bump(acc, key, clean, i);
      const a = acc.get(key)!;
      a.forms.set(clean, (a.forms.get(clean) ?? 0) + 1_000_000);
    }
  });

  // Truncations written without a dot («ULTREX ΣΑΜΠ DEEP CLEAN», «ΣΑΚ ΑΠΟΡ»):
  // a short word only ever seen in capitals that a far more common word starts
  // with. Both conditions are needed — «Μέλι» is short and «Μέλισσα» is more
  // common, but «Μέλι» is also written in normal case, so it stays.
  const longerMax = new Map<string, number>();
  for (const [key, a] of acc) {
    if (key.includes(' ')) continue;
    for (let p = 3; p <= TRUNCATION_MAX_LEN && p < key.length; p++) {
      const pre = key.slice(0, p);
      if ((longerMax.get(pre) ?? 0) < a.count) longerMax.set(pre, a.count);
    }
  }
  const truncated = new Set<string>();
  for (const [key, a] of acc) {
    if (key.includes(' ') || key.length > TRUNCATION_MAX_LEN) continue;
    if ((longerMax.get(key) ?? 0) < a.count * TRUNCATION_RATIO) continue;
    if ([...a.forms.keys()].every(isShouted)) truncated.add(key);
  }

  const terms: SuggestTerm[] = [];
  for (const [key, a] of acc) {
    if (truncated.has(key) || (key.includes(' ') && key.split(' ').some((w) => truncated.has(w)))) continue;
    let best = '';
    let bestQ = -1;
    let bestN = -1;
    for (const [form, n] of a.forms) {
      const q = quality(form);
      if (q > bestQ || (q === bestQ && n > bestN)) {
        best = form;
        bestQ = q;
        bestN = n;
      }
    }
    let dom = -1;
    let domN = 0;
    for (const [d, n] of a.depts) {
      if (n > domN) {
        dom = d;
        domN = n;
      }
    }
    if (domN < a.count * DEPARTMENT_SHARE_MIN) dom = -1;
    terms.push([tidy(best), a.count, dom]);
  }
  terms.sort((x, y) => y[1] - x[1] || x[0].length - y[0].length || (x[0] < y[0] ? -1 : 1));
  if (terms.length > MAX_TERMS) terms.length = MAX_TERMS;

  const departments = deptIds.map((id, i) => ({ id, label: labels[id] ?? id, count: deptCount[i] }));
  return { departments, terms, searches: buildSearches(searchRows, (w) => acc.has(w) || STOP.has(w)), types };
}

// Past searches → one entry per normalised text (accents, case, ς folded) with
// the sessions that made it, the nicest spelling shown. Long ones (a tapped
// product name), numbers and anything few people searched are dropped. So is a word no
// offer's name has: what was searched, by whom and with how many results all come from the
// phone, and a script could have had its own text suggested to everybody.
function buildSearches(rows: SearchRow[], known: (word: string) => boolean): [string, number][] {
  const by = new Map<string, { forms: Map<string, number>; sessions: number }>();
  for (const r of rows) {
    const raw = (r.query ?? '').trim().replace(/\s+/g, ' ');
    if (!raw || raw.length > MAX_SEARCH_LEN || raw.split(' ').length > MAX_SEARCH_WORDS || /\d/.test(raw)) continue;
    const key = normalizeSearchText(raw);
    if (key.length < 3 || r.sessions <= 0 || !key.split(' ').every(known)) continue;
    const a = by.get(key) ?? { forms: new Map(), sessions: 0 };
    a.sessions += r.sessions;
    a.forms.set(raw, (a.forms.get(raw) ?? 0) + r.sessions);
    by.set(key, a);
  }
  const out: [string, number][] = [];
  for (const a of by.values()) {
    if (a.sessions < MIN_SEARCH_SESSIONS) continue;
    let best = '';
    let bq = -1;
    let bn = -1;
    for (const [f, n] of a.forms) {
      const q = quality(f);
      if (q > bq || (q === bq && n > bn)) {
        best = f;
        bq = q;
        bn = n;
      }
    }
    out.push([best, a.sessions]);
  }
  return out.sort((x, y) => y[1] - x[1] || x[0].length - y[0].length).slice(0, 3000);
}

// A completion that is noise whatever its count: the colour «καφέ», a
// one-letter word («Γάλα Δ»).
function isNoise(text: string): boolean {
  const words = text.split(' ');
  if (words.some((w) => w.replace(/[^\p{L}\p{N}]/gu, '').length < 2)) return true;
  return words.some((w) => COLOUR_WORDS.has(normalizeSearchText(w)));
}

// Too few offers to be what someone is after («Καφεστία 2»): listed after the
// ones with enough, never instead of them — a rare word beats no completion.
const isWeak = (text: string, count: number) => count < (text.includes(' ') ? MIN_PHRASE_OFFERS : MIN_WORD_OFFERS);

// 0 = the normalised phrase starts with the query, 1 = a later word does, -1 = no.
function matchTier(norm: string, q: string): number {
  if (norm.startsWith(q)) return 0;
  return norm.includes(' ' + q) ? 1 : -1;
}

const normMemo = new WeakMap<SuggestIndex, string[]>();
function normalisedTerms(index: SuggestIndex): string[] {
  let n = normMemo.get(index);
  if (!n) {
    n = index.terms.map((t) => normalizeSearchText(t[0]));
    normMemo.set(index, n);
  }
  return n;
}

export function suggest(index: SuggestIndex, rawQuery: string): SuggestResult {
  const query = rawQuery.trim();
  const out: SuggestResult = { query, terms: [], categories: [] };
  const base = normalizeSearchText(query).replace(/\s+/g, ' ');
  if (base.length < 2) return out;

  // The query as typed first; for Latin input also the Greek spellings
  // («kafes» → «καφεσ»). Greek input is NOT turned into Latin: «γαλα» would
  // otherwise suggest «Galaxy».
  const isLatin = /^[a-z\s]+$/.test(base);
  const variants = isLatin ? [base, ...expandSearch(query).filter((v) => v !== base)] : [base, ...brandsStarting(base)];

  const norms = normalisedTerms(index);
  const hits: RankedHit[] = [];
  for (let i = 0; i < norms.length; i++) {
    for (let v = 0; v < variants.length; v++) {
      const tier = matchTier(norms[i], variants[v]);
      if (tier >= 0) {
        hits.push({ i, tier, variant: v === 0 ? 0 : 1 });
        break; // the first (best) variant that matches this term
      }
    }
  }
  // Prefix of the phrase beats prefix of a later word; as-typed beats an
  // alternative spelling; then the most-offered, then the shortest.
  hits.sort(
    (a, b) =>
      a.variant - b.variant ||
      a.tier - b.tier ||
      index.terms[b.i][1] - index.terms[a.i][1] ||
      index.terms[a.i][0].length - index.terms[b.i][0].length ||
      a.i - b.i,
  );

  // The catalogue's phrases, noise out, base word before the longer word that
  // only extends it. Used last (fallback) except for the department row.
  const catalogue: number[] = [];
  const caseSeen = new Set<string>();
  for (const h of baseFirst(hits, norms, index.terms)) {
    const norm = norms[h.i];
    if (caseSeen.has(norm) || isNoise(index.terms[h.i][0])) continue;
    // «Κοτόπουλου» under «Κοτόπουλο» is the same search in another case.
    if (isWord(norm) && catalogue.some((j) => isWord(norms[j]) && sameWordOtherCase(norms[j], norm))) continue;
    caseSeen.add(norm);
    catalogue.push(h.i);
    if (catalogue.length >= 40) break;
  }
  // Stable: strong first, then weak, each keeping its order.
  catalogue.sort((x, y) => Number(isWeak(index.terms[x][0], index.terms[x][1])) - Number(isWeak(index.terms[y][0], index.terms[y][1])));
  const taken = catalogue;

  // What goes under the field, best first, at most MAX_SUGGESTED_TERMS:
  //  1. the word being typed, finished («καφ» → Καφές);
  //  2. kinds of the thing («καφές ελληνικός», «γάλα χωρίς λακτόζη») — a tap
  //     narrows the search to that kind;
  //  3. what other people searched, found something for;
  //  4. only then the catalogue's own words and brands.
  const chosen = new Set<string>();
  let exact: SuggestedTerm | undefined;
  // «Σακούλες απορριμμάτων» and «… απορριμάτων», a store's slip, are one suggestion.
  const heard = (norm: string) => norm.split(' ').map(greekSoundKey).join(' ');
  const sameAsChosen = (norm: string) =>
    chosen.has(norm) || [...chosen].some((c) => heard(c) === heard(norm)) || (isWord(norm) && [...chosen].some((c) => isWord(c) && sameWordOtherCase(c, norm)));
  const push = (t: SuggestedTerm) => {
    if (out.terms.length >= MAX_SUGGESTED_TERMS) return;
    const norm = normalizeSearchText(t.text).replace(/\s+/g, ' ');
    if (sameAsChosen(norm)) return;
    // The word as typed is no completion (the first row already searches it);
    // it is only kept, with its offer count, when there is room left.
    if (norm === base) {
      exact ??= t;
      return;
    }
    chosen.add(norm);
    out.terms.push({ ...t, text: upperFirst(t.text) });
  };
  const offersOf = offerCounts(index, norms);
  const searches = (index.searches ?? []).map(([text, n]) => ({ text, n, norm: normalizeSearchText(text).replace(/\s+/g, ' ') }));
  const pastHits = searches.filter((x) => x.norm.startsWith(base) && !isNoise(x.text));

  const kindOffers = (type: string) => index.types?.[type] ?? 0;
  const kinds = base.length >= 3 && index.types
    ? TYPE_PHRASES
        .filter((t) => normalizeSearchText(t.text).startsWith(base) && kindOffers(t.type) >= MIN_TYPE_OFFERS)
        .sort((x, y) => kindOffers(y.type) - kindOffers(x.type))
    : [];
  const asTerm = (t: (typeof TYPE_PHRASES)[number]): SuggestedTerm => ({ text: t.text, count: kindOffers(t.type), q: t.q, type: t.type });
  // «φετ» → Φέτα (the cheese, narrowed) before «Φέτες» (the commonest word).
  kinds.filter((t) => !t.text.includes(' ')).forEach((t) => push(asTerm(t)));
  if (!base.includes(' ') && out.terms.length === 0) {
    const pastWord = pastHits.find((x) => isWord(x.norm));
    if (pastWord) push({ text: pastWord.text, count: offersOf.get(pastWord.norm) ?? 0 });
    else if (pastHits.length === 0) {
      const w = catalogue.find((j) => isWord(norms[j]) && norms[j].startsWith(base));
      if (w !== undefined) push({ text: index.terms[w][0], count: index.terms[w][1] });
    }
  }
  kinds.filter((t) => t.text.includes(' ')).forEach((t) => push(asTerm(t)));
  for (const x of pastHits) push({ text: x.text, count: offersOf.get(x.norm) ?? 0 });
  for (const j of catalogue) push({ text: index.terms[j][0], count: index.terms[j][1] });
  if (exact && out.terms.length < MAX_SUGGESTED_TERMS) out.terms.push({ ...exact, text: upperFirst(exact.text) });

  // Departments: those whose own name has a word starting with the query, then
  // the ONE department the first suggestion lives in. Not every department a
  // matching phrase touches: «γάλα» also reaches «Γαλάκτωμα», and a row «σε
  // Προσωπική Φροντίδα» opens an aisle the shopper did not ask for.
  const named: number[] = [];
  index.departments.forEach((d, i) => {
    if (!d.count) return;
    const words = normalizeSearchText(`${d.id} ${d.label}`).split(/[\s&]+/).filter((w) => w.length >= 3 && !STOP.has(w));
    if (words.some((w) => variants.some((v) => w.startsWith(v)))) named.push(i);
  });
  for (const i of named.slice(0, MAX_SUGGESTED_DEPARTMENTS)) {
    const d = index.departments[i];
    out.categories.push({ id: d.id, label: d.label, count: d.count });
  }
  if (taken.length > 0 && out.categories.length < MAX_SUGGESTED_DEPARTMENTS) {
    const [, count, dept] = index.terms[taken[0]];
    // One offer is not «where this lives».
    if (dept >= 0 && count >= 2 && !named.includes(dept)) {
      const d = index.departments[dept];
      out.categories.push({ id: d.id, label: d.label, count: Math.min(count, d.count) });
    }
  }
  return out;
}

const isWord = (norm: string) => !norm.includes(' ');
const upperFirst = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const countMemo = new WeakMap<SuggestIndex, Map<string, number>>();
function offerCounts(index: SuggestIndex, norms: string[]): Map<string, number> {
  let m = countMemo.get(index);
  if (!m) {
    m = new Map(index.terms.map((t, i) => [norms[i], t[1]]));
    countMemo.set(index, m);
  }
  return m;
}

// Case endings a Greek noun takes without becoming another product: «Κοτόπουλο /
// Κοτόπουλου», «Φρούτα / Φρούτων», «Γιαούρτι / Γιαουρτιού», «Σοκολάτα /
// Σοκολάτας», «Τόνος / Τόνο». Number is NOT folded: «Φέτα» (the cheese) and
// «Φέτες» (slices) are different searches. Works on normalised text (no
// accents, final sigma as σ); Latin words have none of these endings.
const ENDINGS = ['ιου', 'ιων', 'ου', 'ων', 'οσ', 'ασ', 'ησ', 'εσ', 'ια', 'α', 'ο', 'η', 'ι', 'ε', 'υ'];
const GENITIVE = new Set(['ιου', 'ιων', 'ου', 'ων']);

function stemOf(norm: string): [string, string] {
  for (const e of ENDINGS) {
    if (norm.length - e.length >= 3 && norm.endsWith(e)) return [norm.slice(0, -e.length), e];
  }
  return [norm, ''];
}

export function sameWordOtherCase(a: string, b: string): boolean {
  if (a === b) return false;
  if (a + 'σ' === b || b + 'σ' === a) return true;
  const [stemA, endA] = stemOf(a);
  const [stemB, endB] = stemOf(b);
  return stemA === stemB && (GENITIVE.has(endA) || GENITIVE.has(endB));
}

type RankedHit = { i: number; tier: number; variant: number };

// Counts come from offer names, not from what people search, so an inflected
// form can outnumber its own base word: «Γάλακτος» (every milk chocolate) beats
// «Γάλα». Within the leading hits, a single word that another merely extends is
// moved in front of it when it is about as common (BASE_FIRST_RATIO).
function baseFirst(hits: RankedHit[], norms: string[], terms: SuggestTerm[]): RankedHit[] {
  const head = hits.slice(0, BASE_FIRST_WINDOW);
  const placed = new Array<boolean>(head.length).fill(false);
  const out: RankedHit[] = [];
  for (let a = 0; a < head.length; a++) {
    if (placed[a]) continue;
    const long = head[a];
    const longNorm = norms[long.i];
    if (isWord(longNorm)) {
      const bases: number[] = [];
      for (let b = a + 1; b < head.length; b++) {
        if (placed[b]) continue;
        const short = head[b];
        const shortNorm = norms[short.i];
        if (short.variant !== long.variant || short.tier !== long.tier || !isWord(shortNorm)) continue;
        const extra = longNorm.length - shortNorm.length;
        if (extra < 1 || extra > BASE_FIRST_MAX_EXTRA || !longNorm.startsWith(shortNorm)) continue;
        if (terms[short.i][1] * BASE_FIRST_RATIO >= terms[long.i][1]) bases.push(b);
      }
      bases.sort((x, y) => norms[head[x].i].length - norms[head[y].i].length);
      for (const b of bases) {
        out.push(head[b]);
        placed[b] = true;
      }
    }
    out.push(long);
    placed[a] = true;
  }
  return hits.length > head.length ? out.concat(hits.slice(head.length)) : out;
}
