// Words that a text reader saw on a picture → the words that are printed there (2026-12-31).
//
// For leaflets that are pictures (Μασούτης). The reader (Windows' own, no AI) runs over
// every page several times, whole and in pieces, and sees the same line a little
// differently each time. Two things make a word certain:
//   - it is a word of a product name some store uses, or
//   - it looks exactly like one: in Greek mode the reader writes «ΝΙ-ΙΤΕΙΙΑ» for NUTELLA,
//     «LlJRPAK» for LURPAK. `shapeOf` draws both the same way, so they meet.
// Any other word is `unsure`: whoever uses the name decides what to do with it, nothing is
// guessed here.
//
// Pure: no database, no internet. A box is [x0, y0, x1, y1] in pixels of the page.
import { foldText } from '../../lib/product-linker.ts';

const LATIN = { Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X' };
/** How a word is drawn, whatever alphabet it was read in: strokes that the reader mixes up are one. */
export const shapeOf = (word) => word.normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/l/g, 'I').toUpperCase().replace(/[ΑΒΕΖΗΙΚΜΝΟΡΤΥΧ]/g, (c) => LATIN[c]).replace(/Σ/g, 'Σ')
  .replace(/[-–'’.|!]/g, (c) => ('|!'.includes(c) ? 'I' : ''))
  .replace(/[HU]/g, 'II').replace(/[LJ1]/g, 'I').replace(/0/g, 'O');

// Greek capitals as the English reader writes them: «ΣΕΜΕΛΗ» comes out as EEMEAH.
const ENGLISH = { Σ: 'E', Λ: 'A', Δ: 'A', Ξ: 'E', Γ: 'F', Θ: 'O', Φ: 'O', Ω: 'O', Π: 'N', Ψ: 'Y' };
const seenByEnglish = (word) => shapeOf(word).replace(/[ΣΛΔΞΓΘΦΩΠΨ]/g, (c) => ENGLISH[c]);

const letters = (word) => word.replace(/[^\p{L}]/gu, '');
const gammas = (word) => { // every way to read some of its ν as γ, at most three of them
  const at = [...word].flatMap((c, i) => (c === 'ν' ? [i] : [])).slice(0, 3);
  return Array.from({ length: 2 ** at.length - 1 }, (_, m) => [...word].map((c, i) => (at.includes(i) && ((m + 1) >> at.indexOf(i)) & 1 ? 'γ' : c)).join(''));
};
const TO_GREEK = { a: 'α', e: 'ε', i: 'ι', k: 'κ', n: 'η', o: 'ο', p: 'ρ', t: 'τ', u: 'υ', v: 'ν', w: 'ω', x: 'χ', y: 'γ', s: 'ς' };
const TO_LATIN = { α: 'a', ε: 'e', ι: 'i', κ: 'k', η: 'n', ο: 'o', ρ: 'p', τ: 't', υ: 'u', ν: 'v', ω: 'w', χ: 'x', γ: 'y' };
const CAPITAL = Object.fromEntries(Object.entries({ Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X' }).flatMap(([g, l]) => [[g, l], [l, g]]));
/** The same drawing written in the other alphabet, or null: small letters with at most a first capital. */
const otherAlphabet = (word) => {
  const plain = word.normalize('NFD').replace(/\u0301/g, '');
  if (!/^\p{Lu}?\p{Ll}{3,}$/u.test(plain)) return null;
  const map = /^[A-Za-z]+$/.test(plain) ? TO_GREEK : /^\p{Script=Greek}+$/u.test(plain) ? TO_LATIN : null;
  const out = map && [...plain].map((c) => map[c] ?? CAPITAL[c]);
  return out && out.every(Boolean) ? out.join('') : null;
};
const oneApart = (a, b) => {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  let j = 0; while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
};

const triples = (word) => { const s = `^${word}$`; return Array.from({ length: Math.max(0, s.length - 2) }, (_, i) => s.slice(i, i + 3)); };
/** The words of the product names we hold. → { known(word), fix(word), … } */
export function lexicon(names) {
  const words = new Map(); // folded → { n, ways: Map spelling → times }
  for (const name of names) for (const w of name.match(/\p{L}[\p{L}'’]*\p{L}/gu) ?? []) {
    const k = foldText(w); const e = words.get(k) ?? words.set(k, { n: 0, ways: new Map() }).get(k);
    e.n++; e.ways.set(w, (e.ways.get(w) ?? 0) + 1);
  }
  const usual = (e) => [...e.ways].sort((a, b) => b[1] - a[1])[0][0];
  const shapes = new Map(); const byLength = new Map(); const byEnglish = new Map();
  for (const [k, e] of words) { if (e.n < 2) continue; const s = shapeOf(usual(e)); const at = shapes.get(s) ?? shapes.set(s, []).get(s); at.push([k, e]); if (/\p{Script=Greek}/u.test(k) && k.length >= 4) { const v = seenByEnglish(usual(e)); (byEnglish.get(v) ?? byEnglish.set(v, []).get(v)).push([k, e]); } }
  for (const s of shapes.keys()) (byLength.get(s.length) ?? byLength.set(s.length, []).get(s.length)).push(s);
  const known = (word) => (words.get(foldText(word))?.n ?? 0) >= 2;
  const follow = { el: new Map(), en: new Map() }; const total = { el: 0, en: 0 };
  for (const e of words.values()) {
    const w = plainCapitals(usual(e)); const lang = /^\p{Script=Greek}+$/u.test(w) ? 'el' : /^[A-Z]+$/.test(w) ? 'en' : null;
    if (lang) for (const t of triples(w)) { follow[lang].set(t, (follow[lang].get(t) ?? 0) + 1); total[lang]++; }
  }
  /** 'el' or 'en' for a word drawn the same in both («ΚΡΥΜΜΕΝΑ», «ΗΑΡΡΙΗΟΒΒΙ»), null when it can be either. */
  const alphabet = (word) => {
    const caps = plainCapitals(word); const small = otherAlphabet(word);
    const [el, en] = small ? (/^[A-Za-z]/.test(word) ? [plainCapitals(small), caps] : [caps, plainCapitals(small)]) : /^[ΑΒΕΖΗΙΚΜΝΟΡΤΥΧABEZHIKMNOPTYX]{4,}$/.test(caps) ? [inGreek(caps), inLatin(caps)] : [];
    if (!el) return null;
    const fit = (lang, w) => triples(w).reduce((n, t) => n + Math.log(((follow[lang].get(t) ?? 0) + 0.3) / total[lang]), 0) / w.length;
    const by = fit('el', el) - fit('en', en);
    return by > 0.5 ? 'el' : by < -0.5 ? 'en' : null;
  };
  // «μαγικές» is in no list, «μαγική» is: the same word with another ending.
  const stems = new Set(); for (const [k, e] of words) if (e.n >= 2 && k.length >= 5) stems.add(`${k.length} ${k.slice(0, -2)}`);
  const relative = (word) => { const k = foldText(word); return [k.length - 1, k.length, k.length + 1].some((n) => { for (let cut = 1; cut <= 3; cut++) if (n - 2 === k.length - cut && k.length - cut >= 4 && stems.has(`${n} ${k.slice(0, -cut)}`)) return true; return false; }); };
  const memo = new Map();
  /**
   * → { word, sure } : as printed when we know it, the word it is drawn like, or as read.
   * A word nobody uses is sure when it is cleanly written and was `read` so three times.
   */
  const fix = (word, read = 1) => {
    const key = `${word} ${read >= 3}`;
    if (memo.has(key)) return memo.get(key);
    const answer = (() => {
      if (letters(word).length < 2) return { word, sure: true };
      // «ανελάδος» is αγελάδος: in this print the reader takes small γ for ν.
      const own = words.get(foldText(word))?.n ?? 0;
      const [gamma] = gammas(word).map((w) => [w, words.get(foldText(w))?.n ?? 0]).sort((a, b) => b[1] - a[1]);
      if (gamma && gamma[1] >= 2 && gamma[1] >= 4 * own) return { word: gamma[0], sure: true, was: word };
      if (own >= 2) return { word, sure: true };
      const twin = otherAlphabet(word); // «Kapxapia» is καρχαρία, «ωεττεχ» is wettex
      if (twin && known(twin)) { const w = usual(words.get(foldText(twin))); return { word: capitals(word) ? w.toUpperCase() : /^\p{Lu}/u.test(word) ? w[0].toUpperCase() + w.slice(1) : w.toLowerCase(), sure: true, was: word }; }
      if (/[-–]/.test(word) && word.split(/[-–]/).every((w) => letters(w).length < 2 || known(w))) return { word, sure: true }; // «Pro-V»
      if (/^ν/.test(word) && known(`γ${word.slice(1)}`)) return { word: `γ${word.slice(1)}`, sure: true }; // «νλουτένη»
      if (STROKES.test(word) && capitals(word)) { // «ΟΙΙ» is OIL; «AIMAIIE», which no list knows, is not what is printed
        const [best, next] = (shapes.get(shapeOf(word)) ?? []).sort((a, b) => b[1].n - a[1].n);
        return best && (!next || best[1].n >= 4 * next[1].n) ? { word: recase(word, usual(best[1])), sure: true, was: word } : { word, sure: false };
      }
      if (letters(word).length < 4 && clean(word)) return { word, sure: read >= 3 };
      if (read >= 3 && clean(word) && /\p{Ll}/u.test(word)) return { word, sure: !gammas(word).some(relative) };
      const shape = shapeOf(word);
      const same = (shapes.get(shape) ?? []).sort((a, b) => b[1].n - a[1].n);
      if (same.length && (same.length === 1 || same[0][1].n >= 4 * same[1][1].n)) return { word: recase(word, usual(same[0][1])), sure: true, was: word };
      if (shape.length >= 7 && !clean(word)) { // one stroke wrong, and only one word is that near
        const near = [shape.length - 1, shape.length, shape.length + 1].flatMap((n) => byLength.get(n) ?? []).filter((s) => oneApart(s, shape)).flatMap((s) => shapes.get(s)).sort((a, b) => b[1].n - a[1].n);
        if (near.length && near[0][1].n >= 5 && (near.length === 1 || near[0][1].n >= 8 * near[1][1].n)) return { word: recase(word, usual(near[0][1])), sure: true, was: word };
      }
      if (read >= 3 && clean(word)) return { word: alphabet(word) === 'el' ? inGreek(word) : latin(word), sure: true };
      return { word, sure: false };
    })();
    memo.set(key, answer); return answer;
  };
  /** The one Greek word in capitals that the English reader would write so, or null. */
  const greekOf = (english) => {
    if (letters(english).length < 5 || !/^[^a-z]+$/.test(english.replace(/l/g, 'I'))) return null;
    const same = (byEnglish.get(shapeOf(english)) ?? []).sort((a, b) => b[1].n - a[1].n);
    return same.length === 1 || (same.length && same[0][1].n >= 8 * same[1][1].n) ? recase('ΑΒΓ', usual(same[0][1])) : null;
  };
  return { known, fix, greekOf, alphabet, size: words.size, count: (word) => words.get(foldText(word))?.n ?? 0 };
}
// Two bare strokes side by side: a V, H, U, N or IL that came apart.
const STROKES = /[ΙI]{2}/;
// «ΚΥΨΈΛΗ»: capitals stay capitals; a word our names write in small letters keeps them otherwise.
const capitals = (w) => { const l = letters(w); return l.length > 1 && [...l].filter((c) => c === c.toUpperCase() && c !== c.toLowerCase()).length >= l.length * 0.6; };
// One alphabet, usual capitals, at most one accent: a word as people write them.
const clean = (word) => { const w = word.replace(/^([A-Za-z]{3,})'s$/, '$1'); return /^(?:\p{Script=Greek}+|[A-Za-z]+)$/u.test(w) && /^(?:\p{Lu}+|\p{Lu}?\p{Ll}+)$/u.test(w) && !/[^\p{Lu}]*σ$/u.test(w)
  && (w.normalize('NFD').match(/\u0301/g)?.length ?? 0) <= 1; };
// A maker nobody else sells, in capitals that both alphabets share: «ΗΑΡΡΙΗΟΒΒΙ» is HAPPIHOBBI.
const latin = (w) => (/^[ΑΒΕΖΗΙΚΜΝΟΡΤΥΧ]+$/.test(w) ? w.replace(/./g, (c) => LATIN[c]) : w);
const plainCapitals = (w) => w.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
const recase = (read, usual) => (capitals(read) ? usual.normalize('NFD').replace(/\u0301/g, '').normalize('NFC').toUpperCase() : usual);

// What the reader does to a size: «900νρ.», «ιοογρ.», «6Χ23,5νρ.», «Ιλίτ.», «2x14Ογρ».
const DIGIT = { Ο: '0', O: '0', ο: '0', o: '0', Ι: '1', I: '1', l: '1', ι: '1', i: '1' };
export const tidySize = (text) => text
  .replace(/(?<![\p{L}\d])[ΟOοo](?=[.,]\d)/gu, '0') // «ο,5λίτ.»
  .replace(/(?<![\p{L}\d])[ΙIl]\s?(?=(?:lt|It|kg|λ[ίι]τ|L)(?!\p{L}))/gu, '1').replace(/(?<=\d\s?)It(?!\p{L})/gu, 'lt').replace(/(?<=\d\s?)vp(?!\p{L})/gu, 'γρ').replace(/λ[ίιΙ]Τ(?!\p{L})/gu, 'λίτ') // «Ilt», «1 It», «43vp.»
  .replace(/(?<=\d[ΟO0]?\s?)[ΜM][ΙIl]\.?(?!\p{L})/gu, 'ml').replace(/(?<=\d[ΙI1]?)[ΙI](?=\d\s?λ[ίι]τ)/giu, ',') // «2ΟΜΙ», «1Ι5λίτ»
  .replace(/\d[\dΟO]*\s?[ΧχXx×]\s?[\dΟOο]+(?=\s?(?:εκ|cm))/gu, (m) => m.replace(/[ΟOο]/g, '0')).replace(/(\d)[ΟO](?=μ\.)/gu, '$10')
  .replace(/(\d{1,3})[0ΟOοo]\/[0ΟOοo]/g, '$1%')
  .replace(/(?<=\p{Lu}[\p{Lu}l]*)l(?=[\p{Lu}l]|(?!\p{L}))|(?<!\p{L})l(?=\p{Lu}{2})/gu, 'L') // «VIlEDA», «lENOR»
  .replace(/(?<=\p{Ll})[ΙIl|](?=[κά-ώ])/gu, (c, at, all) => (/αντ$/.test(all.slice(0, at)) ? '/' : c)) // «αντ/κό»
  .replace(/(\d[ΟOοo\d]{0,4}|(?<![\p{L}\d])[ΟOοoΙIlιi\d]{1,4})\s?[νγ]ρ(?!\p{L})\.?/gu, (_, n) => `${n.replace(/[ΟOοo]/g, '0')}γρ.`)
  .replace(/(?<![\p{L}\d])([\dΟOοoΙIlιi]{1,5})(?=\s?(?:γρ|ml|λίτ|λιτ|τεμ|κιλ|gr?(?!\p{L})|cl|εκ|μεζ|ΤΕΜ|[ΜM][ΕE][ΖZ]))/gu, (n) => n.replace(/\D/g, (c) => DIGIT[c] ?? c))
  .replace(/(\d[ΟOο]+)(?=γρ|ml|g|τεμ)/gu, (n) => n.replace(/\D/g, '0'))
  .replace(/(\d)\s?[ΧχXx×]\s?(?=[\dΙIl])/gu, '$1x').replace(/x[ΙIl](?=\s?(?:κιλ|λίτ|\d))/gu, 'x1')
  .replace(/(?<=\d)\s(?=(?:γρ|ml|λίτ|τεμ))/gu, '');

// Capitals that both alphabets share take the alphabet of the capitals beside them: «HUNGRY
// ΝΟΤ» is Latin, «ΜΙΚΡΟΙ ΕΝΑΝΤΙΟΝ ΜΕΓΑΛΩΝ» Greek. Alone, a word with ΟΥ, ΜΠ… is Greek.
const SHARED = /(?<!\p{L})[ΑΒΕΖΗΙΚΜΝΟΡΤΥΧABEZHIKMNOPTYX]{2,}(?!\p{L})/gu;
const GREEK_CAPITALS = new Set(['ΤΟ', 'ΤΑ', 'ΤΗ', 'ΜΕ', 'ΚΑΙ', 'ΝΕΟ', 'ΝΕΑ', 'ΟΙ', 'ΕΝΑ', 'ΑΠΟ']);
const inGreek = (w) => w.replace(/[A-Z]/g, (c) => CAPITAL[c] ?? c); const inLatin = (w) => w.replace(/[Α-Ω]/g, (c) => LATIN[c] ?? c);
const oneAlphabet = (text) => {
  const caps = text.match(/(?<!\p{L})\p{Lu}{2,}(?!\p{L})/gu) ?? [];
  const greek = caps.some((w) => /[ΓΔΘΛΞΠΣΦΨΩ]/.test(w)); const latinOnes = caps.some((w) => /[CDFGJLQRSUVW]/.test(w));
  return text.replace(SHARED, (w) => {
    if (GREEK_CAPITALS.has(inGreek(w))) return inGreek(w);
    if (greek !== latinOnes) return greek ? inGreek(w) : inLatin(w);
    return /ΟΥ|ΜΠ|ΝΤ|ΤΗ$|ΟΙ|ΑΙ$|ΚΤ/.test(inGreek(w)) ? inGreek(w) : w;
  });
};

const TOKEN = /[\p{L}][\p{L}'’|!-]*[\p{L}|!]|[^\s]/gu;
/** One read line → { text, sure (share of its letters that are certain), unsure: [words] } */
export function readLine(raw, lex, timesRead = () => 1) {
  const text = tidySize(raw.replace(/[‘’`´]/g, "'"));
  let ok = 0, all = 0; const unsure = [];
  const out = text.replace(TOKEN, (w) => {
    const n = letters(w).length; if (n < 2) return w;
    const r = lex.fix(w, timesRead(w)); all += n; if (r.sure) ok += n; else unsure.push(w);
    return r.word;
  });
  const one = oneAlphabet(out).replace(/(?<=[A-Za-z]{3,} )[ηχ](?= [A-Za-z]{3,})/g, (c) => TO_LATIN[c]); // «drill η fill»
  // «VEGIFRESH—»: the dotted line beside it; «PLAY- DOH»: one word.
  const neat = one.replace(/(?<=\p{L})[—–]+(?=\s|$)/gu, '').replace(/(?<=\p{Lu}{2})- (?=\p{Lu}{2})/gu, '-');
  return { text: neat.replace(/\s+/g, ' ').trim(), ok, all, unsure };
}

const mid = (b) => (b[1] + b[3]) / 2;
const span = (words) => [Math.min(...words.map((w) => w.b[0])), Math.min(...words.map((w) => w.b[1])), Math.max(...words.map((w) => w.b[2])), Math.max(...words.map((w) => w.b[3]))];
const share = (a, b) => (Math.min(a[2], b[2]) - Math.max(a[0], b[0])) / Math.max(a[2] - a[0], b[2] - b[0]);
const textOf = (words) => words.map((w) => w.t).join(' ');
const LATIN_WORD = /^[A-Za-z][A-Za-z'&.-]*[A-Za-z]$/;

/** What the readings have at the place of one word: → the best of them, and how many had it. */
function voteWord(word, readings, lex) {
  const greek = new Map(); const english = new Map();
  for (const { words, lang } of readings) {
    const here = words.filter((v) => { const x = (v.b[0] + v.b[2]) / 2; return x > word.b[0] && x < word.b[2]; });
    if (!here.length || share(span(here), word.b) < 0.75) continue;
    const text = textOf(here); const list = lang === 'en' ? english : greek;
    list.set(text, (list.get(text) ?? 0) + 1);
  }
  const shapes = new Map(); for (const [t, n] of greek) { const k = shapeOf(t).replace(/ /g, ''); shapes.set(k, (shapes.get(k) ?? 0) + n); }
  const choices = [...greek].map(([t, n]) => ({ t, n, r: readLine(t, lex, () => n) }));
  const settled = choices.some((c) => c.r.all > 0 && c.r.ok === c.r.all && c.n >= 2 && lex.known(c.t));
  const greekest = Math.max(0, ...choices.map((c) => lex.count(c.t)));
  // The English reader knows G from 6 and Y from Υ. It has a say only about Latin words, and
  // only where it saw the same drawing as the Greek one, or the Greek one knows no such word.
  for (const [t, n] of english) {
    if (!t.split(' ').every((w) => LATIN_WORD.test(w))) continue;
    const same = shapes.get(shapeOf(t).replace(/ /g, '')) ?? 0;
    if (settled && !(same && lex.count(t) > 3 * greekest)) continue;
    const all = t.split(' ').every((w) => lex.known(w));
    if (!all && t.split(' ').some((w) => lex.alphabet(w) === 'el')) continue; // «Kapxapia», «KPYMMENA»
    if (same || all) choices.push({ t, n: n + same + (all ? 1 : 0) + (settled ? 9 : 0), both: same > 0 && n >= 2, r: readLine(t, lex, () => n + same + 1) });
  }
  const inUse = (t) => t.split(' ').every((w) => letters(w).length < 2 || lex.known(w));
  const worth = (c) => (c.r.ok - 2 * (c.r.all - c.r.ok)) * (1 + c.n) * (inUse(c.t) ? 2 : 1) * (c.both ? 2 : 1); // «ΟΙΟ SPICE» is OLD
  const [best, ...rest] = choices.sort((a, b) => worth(b) - worth(a) || b.n - a.n);
  // «Τζενάκι» eleven times and «Πενάκι», a kind of pasta, seven: both are well written, so nobody knows.
  const word1 = (t) => /^(?:\p{Script=Greek}{4,}|[A-Za-z]{4,})$/u.test(t);
  const rival = best && word1(best.t) && rest.find((c) => c.n >= 3 && c.n >= best.n && word1(c.t) && clean(c.t) && c.r.ok === c.r.all
    && !shapeOf(c.t).includes(shapeOf(best.t)) && !shapeOf(best.t).includes(shapeOf(c.t)) && foldText(c.r.text) !== foldText(best.r.text));
  return best ? { ...best, rival: rival?.t } : { t: word.t, n: 1 };
}

const LATIN_SIZE = /^\d+(?:[.,]\d+)?(?:[xX]\d+)?(?:g|gr|kg|ml|cl|l|lt)\.?$/i;
const digitsOf = (t) => tidySize(t).replace(/\D/g, '');
/**
 * Figures in a name are facts, and the English reader sees them better: → { t, against }.
 * Its text is taken where the Greek one made digits of a sign («8/0» → 810, «20'» → 201) or
 * of a letter («375g» → 3753). Two different numbers of the same length: neither is certain.
 */
function figuresAgree(word, t, readings) {
  if (!/\d/.test(t)) return { t };
  const seen = new Map(); let n = 0;
  for (const { words, lang } of readings) {
    if (lang !== 'en') continue;
    const here = words.filter((v) => { const x = (v.b[0] + v.b[2]) / 2; return x > word.b[0] && x < word.b[2]; });
    if (!here.length || share(span(here), word.b) < 0.9) continue;
    const text = textOf(here).replace(/[‘’`´]/g, "'"); n++; seen.set(text, (seen.get(text) ?? 0) + 1);
  }
  const [[other, times] = []] = [...seen].sort((a, b) => b[1] - a[1]);
  if (!other || times < 2 || times * 2 < n || !/\d/.test(other)) return { t };
  const sign = /^\d+(?:\/\d+|')$/.test(other) && shapeOf(other.replace(/[/']/, '1')) === shapeOf(t);
  if (sign || (LATIN_SIZE.test(other) && /^[\d.,xXΧχ]+[tT]?$/.test(t) && other.length >= t.length - 1)) return { t: other };
  const [a, b] = [digitsOf(t), digitsOf(other)];
  return a !== b && a.length === b.length ? { t, against: `${t}≠${other}` } : { t };
}

/**
 * The Greek reader sometimes leaves a word out and says nothing. Where the English one saw
 * something twice and the Greek one nothing: that word, if there is only one it can be, or
 * what was seen, which no list of names knows, so the name counts as unsure.
 */
function addSkipped(words, same, lex) {
  const seen = [];
  for (const { words: ws, lang } of same) if (lang === 'en') for (const w of ws) {
    if (!/[\p{L}\d]{2}/u.test(w.t)) continue;
    const e = seen.find((x) => share(x.b, w.b) > 0.8); if (e) { e.n++; e.all.push(w.t); } else seen.push({ b: w.b, n: 1, all: [w.t] });
  }
  let out = words;
  for (const e of seen) {
    if (e.n < 2) continue;
    const width = e.b[2] - e.b[0];
    const over = out.filter((w) => Math.min(w.b[2], e.b[2]) > Math.max(w.b[0], e.b[0]));
    const covered = over.reduce((n, w) => n + Math.min(w.b[2], e.b[2]) - Math.max(w.b[0], e.b[0]), 0) / width;
    if (covered > 0.6 || over.some((w) => (Math.min(w.b[2], e.b[2]) - Math.max(w.b[0], e.b[0])) / (w.b[2] - w.b[0]) < 0.8)) continue;
    const t = e.all.find((w) => LATIN_WORD.test(w) && lex.known(w)) ?? e.all.map(lex.greekOf).find(Boolean) ?? e.all[0];
    out = [...out.filter((w) => !over.includes(w)), { t, b: e.b, skipped: true }].sort((a, b) => a.b[0] - b.b[0]);
  }
  return out;
}

/**
 * Every reading of a page → its lines, each once: the longest reading, each word as most
 * readings have it. readings: [{ words, lang? }], lang 'en' for the English reader.
 */
export function bestLines(readings, lex, { minHeight = 14, maxHeight = 40 } = {}) {
  const parts = [];
  for (const { words, lang, way } of readings) { // a line that runs over a gap is two
    let part = [];
    const flush = () => { if (part.length) parts.push({ words: part, lang, near: way === 'near' }); part = []; };
    for (const w of [...words].sort((a, b) => a.b[0] - b.b[0])) { const last = part.at(-1); if (last && w.b[0] - last.b[2] > 0.9 * Math.max(last.b[3] - last.b[1], 18)) flush(); part.push(w); }
    flush();
  }
  const lines = parts.map((l) => ({ ...l, raw: textOf(l.words), b: span(l.words) }))
    .filter((l) => l.b[3] - l.b[1] >= minHeight && l.b[3] - l.b[1] <= maxHeight && /[\p{L}\d]{2}/u.test(l.raw))
    .map((l) => ({ ...l, ...readLine(l.raw, lex) }))
    // Greek seen by the English reader is noise; a line of Latin words may be one the other missed.
    .map((l) => ({ ...l, leads: l.lang !== 'en' || (l.near && l.all >= 3) }));
  // The longest reading leads (a piece of the page can cut a line); which words are right is voted on.
  const score = (l) => l.ok + 0.4 * (l.all - l.ok) + (l.text.match(/\d/g)?.length ?? 0) * 0.5;
  const out = [];
  for (const l of lines.sort((a, b) => (a.lang === 'en') - (b.lang === 'en') || score(b) - score(a))) {
    const over = out.find((o) => Math.abs(mid(o.b) - mid(l.b)) < 11 && Math.min(o.b[2], l.b[2]) - Math.max(o.b[0], l.b[0]) > 0.35 * Math.min(o.b[2] - o.b[0], l.b[2] - l.b[0]));
    if (over) over.same.push(l); else if (l.leads) out.push({ ...l, same: [l] });
  }
  return out.map((o) => {
    const seen = new Map(); // word as read → in how many readings
    const against = [];
    const words = addSkipped(o.words, o.same, lex).map((w) => {
      if (w.skipped) return w;
      const best = voteWord(w, o.same, lex);
      for (const part of best.t.match(TOKEN) ?? []) seen.set(part, Math.max(best.n, seen.get(part) ?? 0));
      const f = figuresAgree(w, best.t, o.same); if (f.against ?? best.rival) against.push(f.against ?? `${best.t}≠${best.rival}`);
      return { ...w, t: f.t };
    });
    const raw = textOf(words);
    return { b: span([{ b: o.b }, ...words]), raw, times: o.same.length, against, ...readLine(raw, lex, (w) => seen.get(w) ?? 1) };
  });
}
