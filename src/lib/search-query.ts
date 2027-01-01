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
import { brandByEar } from './brands-by-ear.ts';
import { amountsAsNumbers } from './written-amount.ts';
import { formsOf, isFiller, isMaybe, isSomeone } from './everyday-words.ts';

// soft: what it is FOR («κιμάς για μπιφτέκια») or a word packs rarely say («νερό μεγάλο»): asked
// with the rest first, let go when nothing says it (softened in lib/search-rank).
export type QueryWord = { text: string; variants: string[]; soft?: 'for' | 'who' | 'maybe' };
// size: written as a size number («νούμερο 5», «Νο5», «μέγεθος 5»).
export type QueryNumber = { value: string; unit: string | null; size?: true };
export type ParsedQuery = { raw: string; words: QueryWord[]; numbers: QueryNumber[] };

// Words that carry no product meaning in a shopper's query.
const STOP = new Set(['με', 'και', 'για', 'σε', 'στο', 'στη', 'στην', 'στον', 'στα', 'το', 'τα', 'τη', 'την', 'τον', 'η', 'ο', 'οι', 'του', 'τησ', 'των', 'απο', 'ενα', 'μια', 'που', 'the', 'and', 'with', 'of', 'εντ']);

// «μπισκότα για παιδιά χωρίς ζάχαρη»: what it is for ends here.
const ENDS_PURPOSE = new Set(['και', 'με', 'χωρισ']);

// Unit spellings (normalized: no accents, σ for ς) → one unit.
const UNITS: Record<string, string> = {
  l: 'l', lt: 'l', ltr: 'l', lit: 'l', liter: 'l', litre: 'l', λ: 'l', λτ: 'l', λιτ: 'l', λιτρο: 'l', λιτρα: 'l', λιτρου: 'l', λιτρων: 'l',
  ml: 'ml', μλ: 'ml',
  kg: 'kg', kgr: 'kg', κ: 'kg', κιλ: 'kg', κιλο: 'kg', κιλα: 'kg', κιλου: 'kg', κιλων: 'kg',
  g: 'g', gr: 'g', γ: 'g', γρ: 'g', γραμ: 'g', γραμμαρια: 'g', γραμμαριων: 'g',
  τεμ: 'pcs', τμχ: 'pcs', τεμαχια: 'pcs', pcs: 'pcs', τεμαχιο: 'pcs', αδα: 'pcs', αδασ: 'pcs', αδεσ: 'pcs',
};

// How each unit is written in product names (normalized), for the ranking.
export const UNIT_PATTERNS: Record<string, string> = {
  l: '(?:l|lt|ltr|λ|λτ|λιτ[α-ω]*|liter|litre)',
  ml: '(?:ml|μλ)',
  kg: '(?:kg|kgr|κ|κιλ[α-ω]*)',
  g: '(?:g|gr|γ|γρ|γραμ[α-ω]*)',
  pcs: '(?:τεμ[α-ω]*|τμχ|pcs|τ|αδ(?:α|ασ|εσ))',
};

const NUMBER_TOKEN = /^(\d+(?:[.,]\d+)?)(%|[a-zα-ω]+)?$/;

// Words that only announce a size number. Stores write «Νο5», «No 5» or
// «Μέγεθος 5», so as a search word «νούμερο» matched nothing: «πάνες νούμερο
// 5» found 0 offers (tester 2026-12-22).
const SIZE_WORD = /^(?:νουμερο|νουμ|νο|no|nο|νo|μεγεθοσ|μεγ|size)$/;
const SIZE_GLUED = /^(?:νουμερο|νο|no|nο|νo)[.°ºο]?(\d{1,2})$/;

// Greek endings that change between singular and plural («ντομάτα» /
// «ντομάτες», «μπανάνες»): the stem finds both. Only for longer words, and the
// stem keeps at least 5 letters — «πανεσ» stays whole.
const ENDINGS = ['εσ', 'ασ', 'οσ', 'ησ', 'ων', 'ου', 'ια', 'α', 'ο', 'η', 'ι', 'ε', 'σ'];
// «κουνούπια» is not «κουνουπίδι»: these keep their ending (persona test r10: cauliflower first).
const NO_STEM = new Set(['κουνουπια', 'κουνουπιων']);
function stemOf(word: string): string | null {
  if (NO_STEM.has(word)) return null;
  if (!/^[α-ω]+$/.test(word)) return null;
  for (const e of ENDINGS) {
    if (word.endsWith(e) && word.length - e.length >= 5) return word.slice(0, -e.length);
  }
  return null;
}

// A plural in -ες also gets its singular spellings: «μπύρες» → «μπυρα»,
// «μπυρη» (its stem «μπυρε» matched nothing). Without them nothing matched, the typo fix turned
// «μπυρες» into «μπαρες» and cereal bars came up as beer (persona round 7).
// A stem under four letters stays whole («πάνες», «φέτες»).
function singularOf(word: string): string[] {
  if (!/^[α-ω]+εσ$/.test(word)) return [];
  const stem = word.slice(0, -2);
  return stem.length >= 4 ? [stem + 'α', stem + 'η'] : [];
}

// Brands with an apostrophe (persona round 8: «kelloggs» found 1 offer,
// «Kellogg's» 17). Stores write «'», «’» or the Greek «΄» (12-19: l'oreal 303
// products, hellmann's 80, johnson's 68, kellogg's 24, lay's 24, l'or 33), and
// shoppers type none of them. Recall matches text as written (an indexed SQL
// expression), so the QUERY carries the spellings: «kelloggs» → «kellogg's»,
// «loreal» / «lor» → «l'oreal» / «l'or», and a typed apostrophe → every mark
// and none.
const APOSTROPHES = ["'", '’', '΄'];
const HAS_APOSTROPHE = /['’΄´`ʼ]/;
export function apostropheForms(word: string): string[] {
  if (!/[a-z]/.test(word)) return [];
  const out = new Set<string>();
  if (HAS_APOSTROPHE.test(word)) {
    const parts = word.split(/['’΄´`ʼ]/);
    out.add(parts.join(''));
    for (const m of APOSTROPHES) out.add(parts.join(m));
  } else {
    if (/^[a-z]{2,}[^s]s$/.test(word)) for (const m of APOSTROPHES) out.add(`${word.slice(0, -1)}${m}s`);
    if (/^[ld][aeiou][a-z]+$/.test(word)) for (const m of APOSTROPHES) out.add(`${word[0]}${m}${word.slice(1)}`);
  }
  out.delete(word);
  return [...out];
}

/** «1+1», «προϊόντα 2+1», «1 + 1 δώρο»: a search for the gift itself → «1+1». Null for anything else. */
export function giftAsked(raw: string): string | null {
  const m = raw.match(/^((?:[α-ω]+ )*)(\d) ?\+ ?(\d)((?: [α-ω]+)*)$/);
  return m && `${m[1]}${m[4]}`.split(' ').every((w) => !w || isFiller(w) || /^(δωρ|δωρεαν)/.test(w) || SMALL_WORDS.has(w)) ? `${m[2]}+${m[3]}` : null;
}
const SMALL_WORDS = new Set(['ολα', 'τα', 'με', 'σε', 'σουπερ', 'μαρκετ']);

export function parseQuery(query: string): ParsedQuery {
  const raw = normalizeSearchText(query.trim()).replace(/\s+/g, ' ');
  const gift = giftAsked(raw);
  if (gift) return { raw: gift, words: [], numbers: [] };
  const foreign = /[äöüßéèàçñ]/i.test(query);
  // A comma between digits is a decimal («1,5 lt»), anywhere else a separator;
  // «μισό κιλό» is a size, not words (lib/written-amount).
  const tokens = amountsAsNumbers(raw).replace(/(?<!\d),|,(?!\d)/g, ' ').split(/[\s;:/()+]+/).filter(Boolean);
  const words: QueryWord[] = [];
  const numbers: QueryNumber[] = [];
  const trimmed = tokens.map((tok) => tok.replace(/^[.\-'"«»#]+|[.\-'"«»]+$/g, ''));
  // «φθηνό μαλακτικό ρούχων»: «φθηνό» is not on the pack (lib/everyday-words); alone it is all there is.
  const says = (t: string) => t.length > 1 && !STOP.has(t) && !UNITS[t] && !isFiller(t) && !NUMBER_TOKEN.test(t);
  const hasThing = trimmed.some(says);
  let purpose = false;
  for (let i = 0; i < trimmed.length; i++) {
    const t = trimmed[i];
    if (!t) continue;
    if (hasThing && isFiller(t)) continue;
    if (t === 'για') { purpose = words.length > 0; continue; }
    if (ENDS_PURPOSE.has(t)) purpose = false;
    const glued = t.match(SIZE_GLUED);
    if (glued) { numbers.push({ value: glued[1], unit: null, size: true }); continue; }
    if (SIZE_WORD.test(t) && /^\d{1,2}$/.test(trimmed[i + 1] ?? '')) {
      numbers.push({ value: trimmed[++i], unit: null, size: true });
      continue;
    }
    const num = t.match(NUMBER_TOKEN);
    if (num && (!num[2] || num[2] === '%' || UNITS[num[2]])) {
      numbers.push({ value: num[1].replace(',', '.') + (num[2] === '%' ? '%' : ''), unit: num[2] && num[2] !== '%' ? UNITS[num[2]] : null });
      continue;
    }
    // «5 λιτρα»: a unit right after a number belongs to it.
    if (UNITS[t] && numbers.length > 0 && numbers[numbers.length - 1].unit == null && !numbers[numbers.length - 1].size && !numbers[numbers.length - 1].value.endsWith('%')) {
      numbers[numbers.length - 1].unit = UNITS[t];
      continue;
    }
    if (t.length < 2 || STOP.has(t) || UNITS[t]) continue;
    // «Schär»: a foreign brand, not Greeklish (lib/search-rank expandSearch).
    // The apostrophe spellings right after the word itself: the catalogue
    // recall reads only the first 12 variants.
    const spelled = foreign && /^[a-z]+$/.test(t) ? [t] : expandSearch(t);
    const variants = new Set<string>([spelled[0] ?? t, ...apostropheForms(t), ...spelled]);
    // «makaronia» gets the Greek word's endings too: it found 183 offers, «μακαρόνια» 260.
    const stem = stemOf(foreign ? t : spelled.find((v) => /^[α-ω]+$/.test(v)) ?? t);
    if (stem) variants.add(stem);
    for (const v of [...variants]) for (const one of singularOf(v)) variants.add(one);
    // «υγρό για τα πιάτα» is written «Υγρό Πιάτων».
    if (purpose) for (const f of formsOf(t)) variants.add(f);
    const soft = purpose ? (isSomeone(t) ? 'who' : 'for') : isMaybe(t) ? 'maybe' : null;
    words.push({ text: t, variants: [...variants], ...(soft ? { soft } : {}) });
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

// ---- Greeklish by sound (owner 2026-12-03: «i searched for dimitriaka but
// found nothing, searched it in Greek and showed plenty») -------------------
// A Latin «i» is ι, η, υ, ει or οι; «o» is ο or ω; «e» is ε or αι — spelling
// out every combination of «dimitriaka» is 125 words. Instead both sides are
// reduced to how they SOUND (soundKey) and the Latin word is matched to the
// most common Greek word of today's offers with the same sound.
const GR_TWO: Record<string, string> = {
  ου: 'u', ει: 'i', οι: 'i', υι: 'i', αι: 'e', αυ: 'av', ευ: 'ev', μπ: 'b', ντ: 'd', γκ: 'g', γγ: 'g',
};
// αυ/ευ sound «af»/«ef» before these (λευκό = lefko), «av»/«ev» elsewhere (αυγά = avga).
const VOICELESS = new Set(['κ', 'π', 'τ', 'χ', 'φ', 'θ', 'σ', 'ξ', 'ψ']);
const GR_ONE: Record<string, string> = {
  α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: '8', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'ks',
  ο: 'o', π: 'p', ρ: 'r', σ: 's', τ: 't', υ: 'i', φ: 'f', χ: 'h', ψ: 'ps', ω: 'o',
};
// Latin spellings with one sound; the letters with several (x, h, b, u) branch.
const LAT_TWO: Record<string, string[]> = {
  th: ['8'], ch: ['h'], kh: ['h'], ph: ['f'], ou: ['u'], ei: ['i'], oi: ['i'], ai: ['e'], mp: ['b'], mb: ['b'], nt: ['d'], nd: ['d'], gk: ['g'], gg: ['g'],
  au: ['av', 'af'], eu: ['ev', 'ef'],
};
const LAT_ONE: Record<string, string[]> = {
  // «yaourti»: y is often γ before a vowel (γιαούρτι).
  y: ['i', 'gi'], w: ['o'], c: ['k'], q: ['k'], j: ['tz'], x: ['h', 'ks'], h: ['h', 'i'], b: ['b', 'v'], u: ['u', 'i'],
};
const MAX_KEYS = 8;
// Greek noun endings as they sound (ες/ας/ος/ης/ια/α/ο/η/ι/ε/ς).
const SOUND_ENDINGS = ['es', 'as', 'os', 'is', 'ia', 'a', 'o', 'i', 'e', 's'];

/** How a normalized Greek word sounds, in Latin letters («δημητριακα» → «dimitriaka»). */
export function greekSoundKey(word: string): string {
  let out = '';
  for (let i = 0; i < word.length; ) {
    let two = GR_TWO[word.slice(i, i + 2)];
    if (two && (two === 'av' || two === 'ev') && VOICELESS.has(word[i + 2])) two = two === 'av' ? 'af' : 'ef';
    if (two) { out += two; i += 2; continue; }
    out += GR_ONE[word[i]] ?? word[i];
    i++;
  }
  return collapse(out);
}

/** The ways a Latin word may sound (a few branches for x, h, b, u). */
export function latinSoundKeys(word: string): string[] {
  let keys = [''];
  for (let i = 0; i < word.length; ) {
    const two = LAT_TWO[word.slice(i, i + 2)];
    const opts = two ?? LAT_ONE[word[i]] ?? [word[i]];
    i += two ? 2 : 1;
    keys = keys.flatMap((k) => opts.map((o) => k + o)).slice(0, MAX_KEYS);
  }
  return [...new Set(keys.map(collapse))];
}

// Sound key → the most common Greek word with that sound, per vocabulary.
const soundMemo = new WeakMap<Map<string, number>, Map<string, { w: string; n: number }>>();
function soundIndex(vocab: Map<string, number>) {
  let idx = soundMemo.get(vocab);
  if (idx) return idx;
  idx = new Map();
  for (const [w, n] of vocab) {
    if (!/^[α-ω]+$/.test(w) || n < RARE) continue;
    const k = greekSoundKey(w);
    const cur = idx.get(k);
    if (!cur || n > cur.n) idx.set(k, { w, n });
  }
  soundMemo.set(vocab, idx);
  return idx;
}

/** A Latin word written the Greek way («dimitriaka», «kafes») → that Greek word. */
export function greekFromLatin(word: string, vocab: Map<string, number>): string | null {
  if (!/^[a-z]{3,}$/.test(word)) return null;
  const idx = soundIndex(vocab);
  let best: { w: string; n: number } | null = null;
  for (const k of latinSoundKeys(word)) {
    const hit = idx.get(k);
    if (hit && (!best || hit.n > best.n)) best = hit;
  }
  if (best) return best.w;
  // Plural ↔ singular («xartia» → χαρτί, as stores write «Χαρτί Υγείας»): the
  // sound without its ending, keeping at least five sounds (as stemOf does).
  for (const k of latinSoundKeys(word)) {
    for (const end of SOUND_ENDINGS) {
      if (!k.endsWith(end) || k.length - end.length < 5) continue;
      const stem = k.slice(0, -end.length);
      for (const tail of ['', ...SOUND_ENDINGS]) {
        const hit = idx.get(stem + tail);
        if (hit && (!best || hit.n > best.n)) best = hit;
      }
    }
  }
  if (best) return best.w;
  // One slip in a LONG word («dimitiaka»): the nearest sound, one edit away.
  // Not below 8 sounds: «almiron» (a baby milk not on offer) would become
  // «αλμυρο» (salty), the class of mistake a tester caught on 12-02.
  let near: { w: string; n: number } | null = null;
  for (const k of latinSoundKeys(word)) {
    if (k.length < 8) continue;
    for (const [key, hit] of idx) {
      if (Math.abs(key.length - k.length) > 1 || editDistance(k, key, 1) > 1) continue;
      if (!near || hit.n > near.n) near = hit;
    }
  }
  return near?.w ?? null;
}

// The other way round: a Latin brand written in Greek letters («νεσκουικ» →
// nesquik, «παμπερς» → pampers) found nothing (persona round 4). Sound key →
// the most common Latin word that can sound like it.
const latinMemo = new WeakMap<Map<string, number>, Map<string, { w: string; n: number }>>();
function latinIndex(vocab: Map<string, number>) {
  let idx = latinMemo.get(vocab);
  if (idx) return idx;
  idx = new Map();
  for (const [w, n] of vocab) {
    if (!/^[a-z]{3,}$/.test(w) || n < RARE) continue;
    for (const k of latinSoundKeys(w)) {
      const cur = idx.get(k);
      if (!cur || n > cur.n) idx.set(k, { w, n });
    }
  }
  latinMemo.set(vocab, idx);
  return idx;
}

/** A Latin word written in Greek letters («νεσκουικ») → that Latin word. */
export function latinFromGreek(word: string, vocab: Map<string, number>): string | null {
  if (!/^[α-ωσ]{3,}$/.test(word)) return null;
  return latinIndex(vocab).get(greekSoundKey(word))?.w ?? null;
}

// vocab: normalized word → how many offers use it.
// A word a few offers use (a store's own typo: «Απορυπαντικό» on 2 offers)
// is corrected too when a near word is far more common («απορρυπαντικο», 900).
const RARE = 5;
// nothing: no result at all — then a little one may become the big one («γιαουρτάκια»).
// known: words some products have, so they are spelled right even when few are on offer: «γαύρος» (2)
// became «γύρος» and «γαύρο» «μαύρο» wine (persona test r10, Φανή). They still become another form of
// themselves («κεριά» → «κερί») and a word that sounds the same («απορυπαντικο», a store's own slip).
export function correctWord(word: string, vocab: Map<string, number>, nothing = true, known?: Set<string>): string | null {
  // A key held down («ααααααα») is no word: it sounded like «AAA» batteries.
  if (/^(.)\1{3,}$/.test(word)) return null;
  // «λεισ» is Lay's, and the search asks for it already: not «λαισ» tights.
  const brand = brandByEar(word);
  if (brand) return (vocab.get(brand) ?? 0) >= RARE ? brand : null;
  const own = vocab.get(word) ?? 0;
  if (own >= RARE) return null;
  // Written as it sounds: «ελεολαδο», «μακαρωνια», «τιρι» (persona test r10: «ελεολαδο» found nothing).
  if (/^[α-ω]{4,}$/.test(word)) {
    const heard = soundIndex(vocab).get(greekSoundKey(word));
    if (heard && heard.w !== word && heard.n >= Math.max(RARE, own * 10)) return heard.w;
  }
  // Greeklish first: a Latin word no offer uses is most likely Greek in Latin letters.
  const greek = greekFromLatin(word, vocab);
  if (greek) return greek;
  const latin = latinFromGreek(word, vocab);
  if (latin) return latin;
  if (word.length < 4) return null;
  // «γιαουρτάκια»: the little one, when no name says it (never «πατατάκια», which are crisps: names say that).
  const little = nothing && word.match(/^([α-ω]{5,}?)(?:ουδ)?ακι(?:α)?$/);
  if (little) {
    let big: { w: string; n: number } | null = null;
    for (const [w, n] of vocab) if (n >= RARE && w.startsWith(little[1]) && w.length <= little[1].length + 2 && (!big || n > big.n)) big = { w, n };
    if (big) return big.w;
  }
  // Two edits only for long words: «almiron» (7, a baby milk not on offer)
  // became «almito» peppers with two (persona test round 2).
  const max = word.length >= 9 ? 2 : 1;
  const cw = collapse(word);
  const right = known?.has(word) ?? false;
  let best: { w: string; d: number; n: number } | null = null;
  for (const [w, n] of vocab) {
    if (w === word || n < Math.max(RARE, own * 10) || Math.abs(w.length - word.length) > max + 1) continue;
    if (right && !w.startsWith(word.slice(0, Math.max(3, word.length - 3)))) continue;
    const d = collapse(w) === cw ? 0 : editDistance(word, w, max);
    if (d > max) continue;
    if (!best || d < best.d || (d === best.d && n > best.n)) best = { w, d, n };
  }
  return best ? best.w : null;
}

// The query with every unknown word replaced by its closest known word, or
// null when nothing changed.
export function correctQuery(p: ParsedQuery, vocab: Map<string, number>, nothing = true, known?: Set<string>): string | null {
  let changed = false;
  const parts = p.words.map((w) => {
    const fixed = correctWord(w.text, vocab, nothing, known);
    if (fixed) changed = true;
    return fixed ?? w.text;
  });
  return changed ? queryText(parts, p.numbers) : null;
}

/** Words and sizes as one query again. */
export function queryText(words: string[], numbers: QueryNumber[]): string {
  return [...words, ...numbers.map((n) => (n.size ? `νο ${n.value}` : n.unit ? `${n.value} ${n.unit}` : n.value))].join(' ');
}
