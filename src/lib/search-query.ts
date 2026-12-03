// A search query as words, sizes and spellings (persona test 2026-12-02: every
// tester hit search). The old search matched the WHOLE query as one phrase, so
// «pampers 5», «πανες pampers», «ελαιολαδο 5 λιτρα» and «φαγε total 2%» found
// nothing, and «κοτοπουλο στηθος» ≠ «στηθος κοτοπουλο». Now:
//   • words — each must appear somewhere (any order), in any of its spellings
//     (greeklish both ways, synonyms, a plural/singular stem);
//   • sizes and numbers («5», «5 λιτρα», «500gr», «2%») never exclude a
//     product, they rank the ones that state them higher (lib/search-rank);
//   • a word nobody wrote («nescfe») is corrected against the words of today's
//     offers (correctQuery).
// Pure and strip-safe: the scripts and the app may import it.
import { expandSearch, normalizeSearchText } from './search-rank.ts';

export type QueryWord = { text: string; variants: string[] };
export type QueryNumber = { value: string; unit: string | null };
export type ParsedQuery = { raw: string; words: QueryWord[]; numbers: QueryNumber[] };

// Words that carry no product meaning in a shopper's query.
const STOP = new Set(['με', 'και', 'για', 'σε', 'στο', 'στη', 'στην', 'στον', 'στα', 'το', 'τα', 'τη', 'την', 'τον', 'η', 'ο', 'οι', 'του', 'τησ', 'των', 'απο', 'ενα', 'μια', 'the', 'and', 'with', 'of']);

// Unit spellings (normalized: no accents, σ for ς) → one unit.
const UNITS: Record<string, string> = {
  l: 'l', lt: 'l', ltr: 'l', lit: 'l', liter: 'l', litre: 'l', λ: 'l', λτ: 'l', λιτ: 'l', λιτρο: 'l', λιτρα: 'l', λιτρου: 'l', λιτρων: 'l',
  ml: 'ml', μλ: 'ml',
  kg: 'kg', kgr: 'kg', κ: 'kg', κιλ: 'kg', κιλο: 'kg', κιλα: 'kg', κιλου: 'kg', κιλων: 'kg',
  g: 'g', gr: 'g', γ: 'g', γρ: 'g', γραμ: 'g', γραμμαρια: 'g', γραμμαριων: 'g',
  τεμ: 'pcs', τμχ: 'pcs', τεμαχια: 'pcs', pcs: 'pcs', τεμαχιο: 'pcs',
};

// How each unit is written in product names (normalized), for the ranking.
export const UNIT_PATTERNS: Record<string, string> = {
  l: '(?:l|lt|ltr|λ|λτ|λιτ[α-ω]*|liter|litre)',
  ml: '(?:ml|μλ)',
  kg: '(?:kg|kgr|κ|κιλ[α-ω]*)',
  g: '(?:g|gr|γ|γρ|γραμ[α-ω]*)',
  pcs: '(?:τεμ[α-ω]*|τμχ|pcs|τ)',
};

const NUMBER_TOKEN = /^(\d+(?:[.,]\d+)?)(%|[a-zα-ω]+)?$/;

// Greek endings that change between singular and plural («ντομάτα» /
// «ντομάτες», «μπανάνες»): the stem finds both. Only for longer words, and the
// stem keeps at least 5 letters — «πανεσ» stays whole.
const ENDINGS = ['εσ', 'ασ', 'οσ', 'ησ', 'ων', 'ου', 'ια', 'α', 'ο', 'η', 'ι', 'ε', 'σ'];
function stemOf(word: string): string | null {
  if (!/^[α-ω]+$/.test(word)) return null;
  for (const e of ENDINGS) {
    if (word.endsWith(e) && word.length - e.length >= 5) return word.slice(0, -e.length);
  }
  return null;
}

export function parseQuery(query: string): ParsedQuery {
  const raw = normalizeSearchText(query.trim()).replace(/\s+/g, ' ');
  // A comma between digits is a decimal («1,5 lt»), anywhere else a separator.
  const tokens = raw.replace(/(?<!\d),|,(?!\d)/g, ' ').split(/[\s;:/()+]+/).filter(Boolean);
  const words: QueryWord[] = [];
  const numbers: QueryNumber[] = [];
  for (const tok of tokens) {
    const t = tok.replace(/^[.\-'"«»]+|[.\-'"«»]+$/g, '');
    if (!t) continue;
    const num = t.match(NUMBER_TOKEN);
    if (num && (!num[2] || num[2] === '%' || UNITS[num[2]])) {
      numbers.push({ value: num[1].replace(',', '.') + (num[2] === '%' ? '%' : ''), unit: num[2] && num[2] !== '%' ? UNITS[num[2]] : null });
      continue;
    }
    // «5 λιτρα»: a unit right after a number belongs to it.
    if (UNITS[t] && numbers.length > 0 && numbers[numbers.length - 1].unit == null && !numbers[numbers.length - 1].value.endsWith('%')) {
      numbers[numbers.length - 1].unit = UNITS[t];
      continue;
    }
    if (t.length < 2 || STOP.has(t) || UNITS[t]) continue;
    const variants = new Set<string>(expandSearch(t));
    const stem = stemOf(t);
    if (stem) variants.add(stem);
    words.push({ text: t, variants: [...variants] });
  }
  return { raw, words, numbers };
}

// True when the query is the plain single-word kind the original ranking was
// tuned on (keep its behaviour exactly).
export const isSimpleQuery = (p: ParsedQuery) => p.words.length <= 1 && p.numbers.length === 0;

// ── Typo correction ────────────────────────────────────────────────────────
// Against the words of today's offers (lib/suggest's index, in memory), so it
// costs nothing per search. Doubled letters are the most common Greek slip
// («απορυπαντικο» / «απορρυπαντικο»), so they are compared collapsed.
const collapse = (s: string) => s.replace(/(.)\1+/g, '$1');

function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

// The single words of lib/suggest's index ([text, offers, dept]) → vocab.
const vocabMemo = new WeakMap<object, Map<string, number>>();
export function vocabularyOf(terms: [string, number, number][]): Map<string, number> {
  const hit = vocabMemo.get(terms);
  if (hit) return hit;
  const vocab = new Map<string, number>();
  for (const [text, n] of terms) {
    if (text.includes(' ')) continue;
    const w = normalizeSearchText(text);
    if (/^[a-zα-ω]{3,}$/.test(w)) vocab.set(w, (vocab.get(w) ?? 0) + n);
  }
  vocabMemo.set(terms, vocab);
  return vocab;
}

// vocab: normalized word → how many offers use it.
// A word a few offers use (a store's own typo: «Απορυπαντικό» on 2 offers)
// is corrected too when a near word is far more common («απορρυπαντικο», 900).
const RARE = 5;
export function correctWord(word: string, vocab: Map<string, number>): string | null {
  const own = vocab.get(word) ?? 0;
  if (word.length < 4 || own >= RARE) return null;
  // Two edits only for long words: «almiron» (7, a baby milk not on offer)
  // became «almito» peppers with two (persona test round 2).
  const max = word.length >= 9 ? 2 : 1;
  const cw = collapse(word);
  let best: { w: string; d: number; n: number } | null = null;
  for (const [w, n] of vocab) {
    if (w === word || n < Math.max(RARE, own * 10) || Math.abs(w.length - word.length) > max + 1) continue;
    const d = collapse(w) === cw ? 0 : editDistance(word, w, max);
    if (d > max) continue;
    if (!best || d < best.d || (d === best.d && n > best.n)) best = { w, d, n };
  }
  return best ? best.w : null;
}

// The query with every unknown word replaced by its closest known word, or
// null when nothing changed.
export function correctQuery(p: ParsedQuery, vocab: Map<string, number>): string | null {
  let changed = false;
  const parts = p.words.map((w) => {
    const fixed = correctWord(w.text, vocab);
    if (fixed) changed = true;
    return fixed ?? w.text;
  });
  if (!changed) return null;
  const nums = p.numbers.map((n) => (n.unit ? `${n.value} ${n.unit}` : n.value));
  return [...parts, ...nums].join(' ');
}
