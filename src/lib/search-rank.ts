// Search relevance — shared by the server search action AND the client
// suggestion dropdown so the two can't drift (they previously each had their
// own copy of the greeklish expansion and both matched bare substrings).
//
// Why this exists: substring LIKE + ORDER BY expiry meant searching "γάλα"
// (milk) returned body lotions ("ΓΑΛΑκτωμα") and honey-milk soaps before any
// actual milk. Ranking principles, in order of weight:
//   1. WHERE the term matches: whole word in the name > word-prefix in the
//      name > substring in the name > description/category only.
//   2. WHAT the user means: the query runs through the same categorizer the
//      catalog uses — "γάλα" maps to Γαλακτοκομικά, so dairy rows outrank a
//      soap whose scent name also contains the word.
//   3. Popularity (hotScore) breaks ties, never decides relevance.
//
// Pure + strip-safe (no enums/decorators) — imported by .mjs-style client
// components and server actions alike.

import { categorize } from './categories';

const GREEKLISH_MAP: Record<string, string> = {
  th: 'θ', ch: 'χ', ps: 'ψ', ou: 'ου', mp: 'μπ',
  a: 'α', b: 'β', g: 'γ', d: 'δ', e: 'ε',
  z: 'ζ', h: 'η', i: 'ι', k: 'κ', l: 'λ',
  m: 'μ', n: 'ν', x: 'ξ', o: 'ο', p: 'π',
  r: 'ρ', s: 'σ', t: 'τ', u: 'υ', y: 'υ',
  f: 'φ', v: 'β', w: 'ω', q: 'κ',
};

// Written in normalised form (no accents, final sigma as «σ») because that is
// what both the SQL recall and the ranking compare against.
const SYNONYMS = [
  ['gouda', 'γουδα', 'γκουντα'],
  ['bacon', 'μπεικον', 'μπεηκον'],
  ['edam', 'ενταμ'],
  ['cheddar', 'τσενταρ'],
  ['kelloggs', 'κελογκσ'],
  ['quaker', 'κουακερ'],
  ['pampers', 'παμπερσ'],
  // Words the chains write two ways. Counts are live offers per spelling on
  // 2026-11-16 (.local-scratch/spelling-pairs.mjs): a shopper typing one
  // spelling was not shown the other.
  ['μπυρ', 'μπιρ'], // μπύρα 17 / μπίρα 58
  ['beer', 'μπυρα', 'μπιρα'],
  ['ντοματ', 'τοματ'], // ντομάτα 47 / τομάτα 192
  ['τσιπσ', 'chips'], // 26 / 33
  ['εσπρεσο', 'εσπρεσσο', 'espresso'], // 0 / 0 / 121
  ['καπουτσινο', 'cappuccino'], // 0 / 17
  ['πιτσα', 'pizza'], // 37 / 16
  ['μπεργκερ', 'burger'], // 2 / 13
  ['κρακερ', 'cracker'], // 8 / 15
  ['βοτκα', 'vodka'], // 5 / 8
  ['ουισκι', 'whisky', 'whiskey'], // 22 / 7 / 2
  ['κετσαπ', 'ketchup'], // 59 / 4
  ['σαμπουαν', 'shampoo'], // 408 / 27
  ['γιαουρτι', 'yogurt', 'yoghurt'], // 109 / 10 / 6
  ['κρουασαν', 'croissant'], // 75 / 3
  ['mayonnaise', 'μαγιονεζα'],
  ['μαγιονεζα', 'mayo'], // 50 / 11
  ['σοκολατα', 'chocolate'], // 508 / 38
  ['τοστ', 'toast'], // 88 / 5
];

export function normalizeSearchText(s: string | null | undefined): string {
  // Final-sigma folding is load-bearing: JS lowercases a trailing Σ to «ς»
  // (context-sensitive) while Postgres lower() always yields «σ» — without
  // folding both to «σ», "kafes"→"καφεσ" never matches "Καφές" in SQL and the
  // JS ranking disagrees with recall (tour bug 2026-07-07: zero offers for
  // the greeklish example our own empty-state suggests). Keep in sync with
  // the translate(…, 'ς', 'σ') wrappers in search-deals + get-catalog-products.
  return (s ?? '').toLowerCase().replace(/ς/g, 'σ').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function greeklishToGreek(text: string): string {
  const lower = text.toLowerCase();
  let result = '';
  let i = 0;
  while (i < lower.length) {
    const two = lower[i] + (lower[i + 1] ?? '');
    if (GREEKLISH_MAP[two]) { result += GREEKLISH_MAP[two]; i += 2; }
    else if (GREEKLISH_MAP[lower[i]]) { result += GREEKLISH_MAP[lower[i]]; i++; }
    else { result += lower[i]; i++; }
  }
  return result;
}

// Query → all the spellings it might appear as (greeklish both ways, common
// ambiguity fixes, brand synonyms). Identical behavior to the two previous
// inline copies; now there is exactly one.
export function expandSearch(query: string): string[] {
  const raw = normalizeSearchText(query.trim());
  if (!raw) return [];
  const terms = new Set<string>([raw]);

  const isLatin = /^[a-zA-Z\s]+$/.test(raw);
  if (isLatin) {
    const greek = normalizeSearchText(greeklishToGreek(raw));
    terms.add(greek);
    if (raw.includes('x')) terms.add(greek.replace(/ξ/g, 'χ'));
    if (raw.includes('h')) {
      terms.add(greek.replace(/η/g, 'χ'));
      terms.add(greek.replace(/η/g, 'ι'));
    }
    if (raw.includes('u')) terms.add(greek.replace(/ου/g, 'υ'));
    if (raw.includes('y')) terms.add(greek.replace(/υ/g, 'ι'));
    if (raw.includes('w')) terms.add(greek.replace(/ω/g, 'ο'));
    if (raw.includes('b')) terms.add(greek.replace(/β/g, 'μπ'));
    if (raw.includes('d')) terms.add(greek.replace(/δ/g, 'ντ'));
    if (raw.includes('g')) terms.add(greek.replace(/γ/g, 'γκ'));
    if (raw.includes('c')) terms.add(greek.replace(/ψ/g, 'κ').replace(/τσ/g, 'κ'));
  } else {
    const grToLat: Record<string, string> = {
      'α': 'a', 'β': 'v', 'γ': 'g', 'δ': 'd', 'ε': 'e', 'ζ': 'z', 'η': 'h', 'θ': 'th',
      'ι': 'i', 'κ': 'k', 'λ': 'l', 'μ': 'm', 'ν': 'n', 'ξ': 'x', 'ο': 'o', 'π': 'p',
      'ρ': 'r', 'σ': 's', 'ς': 's', 'τ': 't', 'υ': 'y', 'φ': 'f', 'χ': 'x', 'ψ': 'ps', 'ω': 'o',
    };
    let latin = '';
    for (let i = 0; i < raw.length; i++) latin += grToLat[raw[i]] || raw[i];
    terms.add(latin);
    if (raw.includes('χ')) {
      terms.add(latin.replace(/x/g, 'h'));
      terms.add(latin.replace(/x/g, 'ch'));
    }
    if (raw.includes('η')) terms.add(latin.replace(/h/g, 'i'));
    if (raw.includes('υ')) {
      terms.add(latin.replace(/y/g, 'u'));
      terms.add(latin.replace(/y/g, 'i'));
    }
    if (raw.includes('ω')) terms.add(latin.replace(/o/g, 'w'));
    if (raw.includes('β')) terms.add(latin.replace(/v/g, 'b'));
  }

  const expanded = new Set<string>();
  for (const term of terms) {
    expanded.add(term);
    for (const group of SYNONYMS) {
      for (const syn of group) {
        if (term.includes(syn)) {
          for (const s of group) expanded.add(term.replace(syn, s));
        }
      }
    }
  }
  return Array.from(expanded);
}

export type SearchableDeal = {
  productName?: string | null;
  description?: string | null;
  category?: string | null;
  hotScore?: number | null;
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const B = '[^a-z0-9α-ωϊϋΐΰς]'; // not-a-word-char (normalized text)
const SHORT_SUBSTRING_MIN = 5;

// «Μελιτζάνες Ιμάμ με φέτα», «Πρωτεΐνη ορού γάλακτος με γάλα»: after «με» /
// «και» / «&» the word names an INGREDIENT, not the product; after «χωρίς»
// («Κέτσαπ χωρίς ζάχαρη») even less. Searching «φέτα» must show feta first
// (owner's catalogue, 2026-12-02: the dishes came first). Such a match loses
// this much — below the product itself even with the department boost and an
// offer's popularity tiebreak on top. (Text is normalized: «χωρίς» → «χωρισ».)
export const INGREDIENT_PENALTY = 45;
const INGREDIENT_BEFORE = /(^|[^a-z0-9α-ωϊϋΐΰς])(με|και|&|with|χωρισ|without)[^a-z0-9α-ωϊϋΐΰς]*$/;

// Every place `re` (global) matches in `name` is right after an ingredient word.
function onlyAsIngredient(re: RegExp, name: string): boolean {
  let any = false;
  re.lastIndex = 0; // the caller's .test() moved it; matchAll starts from it
  for (const m of name.matchAll(re)) {
    any = true;
    if (!INGREDIENT_BEFORE.test(name.slice(0, m.index + m[1].length))) return false;
  }
  return any;
}

// How strongly one term matches one deal. 0 = no match.
function termScore(term: string, name: string, rest: string): number {
  if (!term || term.length < 2) return 0;
  const t = escapeRe(term);
  const whole = new RegExp(`(^|${B})${t}(?=${B}|$)`, 'g');
  if (whole.test(name)) return onlyAsIngredient(whole, name) ? 100 - INGREDIENT_PENALTY : 100; // whole word in name
  const prefix = new RegExp(`(^|${B})${t}`, 'g');
  if (prefix.test(name)) return onlyAsIngredient(prefix, name) ? 70 - INGREDIENT_PENALTY : 70; // word-prefix in name
  // Very short bare substrings are usually false positives in Greek search:
  // "gala" should not match "μεγάλα". Prefixes still match ("γάλακτος").
  if (name.includes(term)) return term.length >= SHORT_SUBSTRING_MIN ? 35 : 0;
  if (rest.includes(term)) return 10;                            // description/category only
  return 0;
}

export const CATEGORY_INTENT_BOOST = 50;

export function searchIntentDepartment(query: string, terms = expandSearch(query)): string {
  const direct = categorize(query);
  if (direct !== 'Άλλο') return direct;

  // Greeklish queries ("gala") need the expanded Greek spelling ("γαλα") for
  // intent. Without this, exact scent words in soap/body-care tied real dairy.
  for (const term of terms) {
    const dept = categorize(term);
    if (dept !== 'Άλλο') return dept;
  }
  return 'Άλλο';
}

export function scoreSearchResult<T extends SearchableDeal>(
  query: string,
  deal: T,
  terms = expandSearch(query),
  intentDept = searchIntentDepartment(query, terms)
): number {
  if (terms.length === 0) return 0;

  const name = normalizeSearchText(deal.productName);
  const rest = `${normalizeSearchText(deal.description)} ${normalizeSearchText(deal.category)}`;
  let best = 0;
  for (const term of terms) {
    const s = termScore(term, name, rest);
    if (s > best) best = s;
  }
  if (best === 0) return 0;
  const candidateDept = deal.category || categorize(deal.productName);
  if (intentDept !== 'Άλλο' && candidateDept === intentDept) best += CATEGORY_INTENT_BOOST;
  best += Math.min(Math.max(deal.hotScore ?? 0, 0), 60) * 0.1; // popularity = tiebreak only
  return best;
}

// Rank a candidate list for a query. Returns matches only, best first.
export function rankSearchResults<T extends SearchableDeal>(query: string, deals: T[]): T[] {
  const terms = expandSearch(query);
  if (terms.length === 0) return [];

  // What department does this query "mean"? Reuses the catalog categorizer, so
  // searching a staple boosts the rows that live where the staple lives.
  const intentDept = searchIntentDepartment(query, terms);

  const scored: { deal: T; score: number }[] = [];
  for (const deal of deals) {
    const score = scoreSearchResult(query, deal, terms, intentDept);
    if (score === 0) continue;
    scored.push({ deal, score });
  }

  return scored.sort((a, b) => b.score - a.score).map((x) => x.deal);
}
