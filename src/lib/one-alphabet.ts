// A word typed in two alphabets: «Mπύρα» with a Latin M, «Νutella» with a Greek Ν. It looks
// right on every screen, and nobody who types it properly finds it (979 products on sale had
// such a word on 2026-12-24; of 60 tried, 39 could not be found).
//
// Only a word that has both is touched; «Nescafe Κλασικός» is two words. No import: the
// importers, the nightly jobs and the site share this file.

// Capitals look the same in both; of the small letters only some do.
const TO_GREEK: Record<string, string> = {
  A: 'Α', B: 'Β', E: 'Ε', Z: 'Ζ', H: 'Η', I: 'Ι', K: 'Κ', M: 'Μ', N: 'Ν', O: 'Ο', P: 'Ρ', T: 'Τ', Y: 'Υ', X: 'Χ',
  a: 'α', b: 'β', e: 'ε', i: 'ι', k: 'κ', m: 'μ', n: 'ν', o: 'ο', p: 'ρ', t: 'τ', u: 'υ', v: 'ν', x: 'χ', z: 'ζ',
  á: 'ά', é: 'έ', í: 'ί', ó: 'ό', ú: 'ύ',
};
const TO_LATIN: Record<string, string> = {
  Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X',
  α: 'a', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x', ά: 'á', έ: 'é', ί: 'í', ό: 'ó',
};
const GREEK = 'Ͱ-Ͽἀ-῿';
const LATIN = 'A-Za-zÀ-ÖØ-öø-ɏ';
const MIXED = new RegExp(`[${LATIN}][${GREEK}]|[${GREEK}][${LATIN}]`);
const WORD = new RegExp(`[${LATIN}${GREEK}]{2,}`, 'g');
const isGreek = (ch: string) => /[Ͱ-Ͽἀ-῿]/.test(ch);
// Small letters give the alphabet away («Ιt», «Kρι»), except the three that look the same.
const SPEAKS = /[a-zα-ωά-ώ]/;
const SAME = /[oοvνxχ]/;
// Letters of one alphabet only: what the rest of the name is written in.
const ONLY_GREEK = /[ΓΔΘΛΞΠΣΦΨΩα-νξπ-ωά-ώ]/g;
const ONLY_LATIN = /[CDFGJLQRSUVWa-npqrstuwyz]/g;
const countOf = (s: string, re: RegExp) => s.match(re)?.length ?? 0;

function change(word: string, map: Record<string, string>, from: (ch: string) => boolean): string | null {
  let out = '';
  for (const ch of word) {
    if (!from(ch)) out += ch;
    else if (map[ch]) out += map[ch];
    else return null;
  }
  return out;
}

/** The same text, each word in one alphabet. A word that belongs to neither («PeneloΠe») stays as it is. */
export function oneAlphabet(text: string): string {
  if (!MIXED.test(text)) return text;
  return text.replace(WORD, (word, at: number) => {
    if (!MIXED.test(word)) return word;
    // «20Δx18Y»: a size, not a word.
    if (/\d/.test(text[at - 1] ?? '') && /\d/.test(text[at + word.length] ?? '')) return word;
    const greek = change(word, TO_GREEK, (ch) => !isGreek(ch));
    const latin = change(word, TO_LATIN, isGreek);
    if (!greek || !latin) return greek ?? latin ?? word;
    // Letters that exist in both («KΡΙ», «Βio»): its small letters say. Capitals only: Greek
    // («IATΡ. ΜΑΣΚΑ»), unless most of the word and of the name is Latin («ΝΑPPY BIRTHDAY»).
    const small = [...word].filter((ch) => SPEAKS.test(ch) && !SAME.test(ch));
    const mostGreek = (list: string[]) => list.filter(isGreek).length * 2 >= list.length;
    if (small.length) return mostGreek(small) ? greek : latin;
    return mostGreek([...word]) || countOf(text, ONLY_GREEK) >= countOf(text, ONLY_LATIN) ? greek : latin;
  });
}
