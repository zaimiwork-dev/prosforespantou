// The words of Discount Markt's names, for the leaflet and for its website alike:
// two texts are the same item when they say the same, whatever the order, the
// accents or the alphabet the designer typed them in.
import { foldText } from '../../lib/product-linker.ts';

export const tidy = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

// Capitals and small letters that look the same in both alphabets.
const PAIRS = 'AΑ BΒ EΕ ZΖ HΗ IΙ KΚ MΜ NΝ OΟ PΡ TΤ YΥ XΧ aα oο vν iι uυ kκ xχ pρ'.split(' ');
const TO_GREEK = new Map(PAIRS.map(([l, g]) => [l, g]));
const TO_LATIN = new Map(PAIRS.map(([l, g]) => [g, l]));
const GREEK = /\p{Script=Greek}/u;
const LATIN = /\p{Script=Latin}/u;
const change = (word, map) => [...word].map((c) => map.get(c) ?? c).join('');

/**
 * The designers type «ΑΛΛΑΤΙΝH» with a Latin H and «ΤΗΕ FAMOUS» with Greek
 * letters: it looks right and nobody finds it. A letter that exists in one
 * alphabet only decides for its word; a word of capitals without such a letter
 * follows the capitals beside it.
 */
export function oneAlphabet(text) {
  const parts = text.replace(/µ/g, 'μ').split(/(\p{L}+)/u);
  const verdict = (word) => {
    const greek = [...word].some((c) => GREEK.test(c) && !TO_LATIN.has(c));
    const latin = [...word].some((c) => LATIN.test(c) && !TO_GREEK.has(c));
    return greek === latin ? null : greek ? 'greek' : 'latin';
  };
  const capitals = (word) => word === word.toUpperCase();
  for (let i = 1; i < parts.length; i += 2) {
    const word = parts[i];
    let to = verdict(word);
    if (!to && capitals(word) && word.length > 1) {
      const beside = [i - 2, i + 2].filter((k) => parts[k] && capitals(parts[k]) && parts[k].length > 1 && /^\s+$/.test(parts[(i + k) / 2])).map((k) => verdict(parts[k])).filter(Boolean);
      if (new Set(beside).size === 1) to = beside[0];
    }
    if (!to && GREEK.test(word) && LATIN.test(word)) to = 'greek';
    if (to) parts[i] = change(word, to === 'greek' ? TO_GREEK : TO_LATIN);
  }
  return parts.join('');
}

// The words of a name whatever their order, alphabet, accents or brackets.
// «4x500ml» of a «3+1 Δώρο» is the 500ml the leaflet prints.
const LOOKS = new Map('aα bβ eε hη iι kκ mμ nν oο pρ tτ uυ vν xχ yυ zζ'.split(' ').map(([l, g]) => [l, g]));
const PER_WHAT = /\((?:το κιλό|η μερίδα)\)/giu;
// «2 λιτ», «2lt» and «2 λίτρα» are one size.
const UNITS = Object.entries({ lt: 'λιτρα|λιτρο|λιτ|lt|l', ml: 'ml', γρ: 'γρ|gr|g', κιλ: 'κιλα|κιλο|κιλ|kg', τεμ: 'τεμαχια|τεμ', μεζ: 'μεζουρεσ|μεζ' })
  .map(([unit, ways]) => [new RegExp(`(\\d)\\s*(?:${ways})(?![a-zα-ω])`, 'g'), `$1${unit}`]);
export function wordsOf(text) {
  let t = String(text ?? '').replace(PER_WHAT, ' ').replace(/µ/g, 'μ').replace(/(\d)\s*[x×]\s*(?=\d)/g, '$1x');
  const gift = t.match(/(\d)\s*\+\s*(\d)\s*δ[ώω]ρο/iu);
  if (gift) t = t.replace(gift[0], ' ').replace(new RegExp(`(?<!\\d)${Number(gift[1]) + Number(gift[2])}x(?=\\d)`), '');
  const sized = UNITS.reduce((s, [ways, unit]) => s.replace(ways, unit), foldText(t));
  const words = sized.split(/[^a-z0-9α-ω]+/).filter(Boolean).map((w) => (/\d/.test(w) ? w : change(w, LOOKS)));
  // «3x250γρ» and «250γρ 3τεμ» say the same.
  return words.flatMap((w) => { const m = w.match(/^(\d+)x(\d.*[a-zα-ω])$/); return m ? [m[2], `${m[1]}τεμ`] : [w]; });
}
export const keyOf = (words) => [...new Set(words)].sort().join(' ');
/** Is this maker named in the text? «McVITIES» in «McVitie's Tartlets», «ΗΒΗ» in «Ήβη Σόδα». */
export const saysMaker = (text, maker) => Boolean(maker) && wordsOf(text).join('').includes(wordsOf(maker).join(''));
