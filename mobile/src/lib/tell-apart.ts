// Names that read the same once a card cuts them: nine creams in a row all said
// «L'OREAL Κρέμα Προσώπου …», and the whole milk looked like the light one
// («GMUNDNER MILCH Υψηλής …»). About one offer in eight of a search (2027-01-01).
// The card stays the same size: in such a name the words that only say the kind
// make room for the one that tells it apart («L'OREAL Κρέμα Νύχτας …»). Another
// name that fits stays as it is, and one that does not goes without the words that say
// nothing (EMPTY below). The full one is read out and on the product's page.
// Pure: tested in tell-apart.test.ts.

import { fitFontSize, linesAt } from '@/lib/fit-text';

export const foldWord = (w: string) =>
  w.toLocaleLowerCase('el').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ς/g, 'σ').replace(/[^\p{L}\p{N}]/gu, '');

// Words that say what is NOT in it or which make it is: never dropped, however
// many cards share them. Searching «μακαρόνια χωρίς γλουτένη» showed «Barilla
// No.5», the name of the wheat pasta, and «Χωρίς προσθήκη ζάχαρης» became
// «προσθήκη ζάχαρης» (persona test r9, Ελένη, whose son is lactose intolerant).
const TELLS = /^(γλουτεν|gluten|λακτοζ|lacto|freelact|ζαχαρ|sugar|αλκοολ|αλατ|αναλατ|ολικησ|αλεσησ|integrale|βιολογικ|bio|organic|βρεφικ|παιδικ|νηστισιμ|vegan|φυτικ|light|zero|free|ντεκαφ|decaf|κατσικ|προβει|αμυγδαλ|βρωμησ|σογιασ)/;
const WITHOUT = /^([χx]ωρισ|ανευ|without|no|non|0)$/;

/** Which words of a name may never be left out: TELLS, and what follows a «χωρίς» (with it). */
export function telling(words: string[]): Set<number> {
  const keep = new Set<number>();
  words.forEach((w, i) => {
    const f = foldWord(w);
    if (TELLS.test(f)) keep.add(i);
    if (!WITHOUT.test(f)) return;
    // «Χωρίς προσθήκη ζάχαρης», «Χωρίς Ζάχαρη & Γλουτένη»
    for (let j = i; j < Math.min(words.length, i + 5); j++) keep.add(j);
  });
  return keep;
}

// «Aγελαδινό» with a Latin A reads like the Greek word beside it.
const LATIN_TWIN: Record<string, string> = { a: 'α', b: 'β', e: 'ε', h: 'η', i: 'ι', k: 'κ', m: 'μ', n: 'ν', o: 'ο', p: 'ρ', t: 'τ', x: 'χ', y: 'υ', z: 'ζ', v: 'ν', u: 'υ' };
const foldLook = (w: string) => {
  const f = foldWord(w);
  return /[α-ω]/.test(f) && /[a-z]/.test(f) ? f.replace(/[a-z]/g, (c) => LATIN_TWIN[c] ?? c) : f;
};

const splitWords = (name: string) => name.split(/\s+/).filter(Boolean);
const SIZE = /^\d+(?:[.,]\d+)?(?:[xχ×]\d+(?:[.,]\d+)?)?(?:g|gr|grs|γρ|kg|κιλ[όο]?|ml|lt|l|τμχ|τεμ|μεζ)?\.?$/iu;
/** The same word in two spellings or endings: «Σπρέι» / «Σπρέυ», «Κανονικά» / «Κανονικό». */
const same = (a: string, b: string) =>
  a === b || (a.length >= 5 && b.length >= 5 && !/\d/.test(a + b) && Math.abs(a.length - b.length) <= 1 && a.slice(0, -1).startsWith(b.slice(0, -2)));


/**
 * For each name that begins like another one near it: the places of the words
 * where the two part. Names that part within their first two words are left out.
 * `near`: cards further apart than this are never on the screen together, and a
 * list that grows as it is read must not rename what was read.
 */
export function tellApart(list: readonly { id: string; name: string }[], near = 30): Map<string, number[]> {
  const rows = list.map((x, i) => {
    const words = splitWords(x.name);
    return { id: x.id, i, words, folded: words.map(foldLook) };
  });
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    if (r.words.length < 3) continue;
    const key = r.folded[0] + ' ' + r.folded[1];
    const g = groups.get(key);
    if (g) g.push(r); else groups.set(key, [r]);
  }
  const out = new Map<string, number[]>();
  for (const g of groups.values()) {
    for (const a of g) {
      const at = new Set<number>();
      for (const b of g) {
        if (a === b || Math.abs(a.i - b.i) > near) continue;
        let k = 2;
        while (k < a.words.length && k < b.words.length && same(a.folded[k], b.folded[k])) k++;
        if (k >= a.words.length && k >= b.words.length) continue; // the same name
        const mine = Math.min(k, a.words.length - 1);
        // Two packs of the same thing: the size has its own line.
        if (SIZE.test(a.words[mine]) || (b.words[k] !== undefined && SIZE.test(b.words[k]))) continue;
        at.add(mine);
      }
      if (at.size > 0) out.set(a.id, [...at].sort((x, y) => x - y));
    }
  }
  return out;
}

// What the photo and the list already say: the kind of thing («Απορρυπαντικό
// Πλυντηρίου Ρούχων»). ONLY these may be left out. Never a taste, a make, a form
// or what it is from: «Χυμός Μήλο Πορτοκάλι» without «Μήλο» is another juice, a
// «Φίλτρου» coffee is not an instant one, «με γεύση φουντούκι» is not «με φουντούκι».
const KIND = new RegExp('^(?:' + [
  'απορρυπαντικο', 'μαλακτικο', 'πλυντηριου', 'ρουχων', 'πιατων', 'καθαριστικο', 'καθαρισμου', 'αρωματικο', 'χωρου',
  'αποσμητικο', 'σωματοσ', 'σωμ', 'προσωπου', 'χεριων', 'μαλλιων', 'μαλλια', 'βαφη', 'σαμπουαν', 'αφρολουτρο', 'αφροντουσ', 'κρεμοσαπουνο',
  'οδοντοκρεμα', 'οδοντοβουρτσα', 'ξυραφακια', 'ξυρισματοσ', 'ντεμακιγιαζ',
  'σερβιετεσ', 'σερβιετακια', 'μωρομαντηλα', 'μαντηλακια', 'πανεσ', 'χαρτι', 'χαρτομαντηλα', 'σακουλεσ', 'προφυλακτικα',
  // Cow's milk is what milk is; a goat's says so.
  'αγελαδινο', 'αγελαδοσ',
  'παγωτο', 'καφεσ', 'τσαι', 'χυμοσ', 'αναψυκτικο', 'μπιρα', 'μπυρα', 'οινοσ', 'κρασι',
  'μπισκοτα', 'μπαρεσ', 'μπαρα', 'δημητριακων', 'δημητριακα', 'πατατακια', 'κριτσινια', 'παξιμαδια', 'φρυγανιεσ',
  'ψωμι', 'αλευρι', 'ζυμαρικα', 'μακαρονια', 'ελαιολαδο', 'τονοσ',
].join('|') + ')$');
// Also a taste («Γκρανόλα Σοκολάτα», «Αφρόλουτρο Γιαούρτι»): the kind only near
// the maker's name, with no other kind before it.
const KIND_FIRST: Record<string, number> = { σοκολατα: 1, σοκολατακια: 1, μαρμελαδα: 2, γιαουρτι: 2, γαλα: 3 };
const BEFORE_TASTE = /^(?:με|και|απο|γευση|αρωμα|)$/;
// Left out together or not at all.
const PHRASES = [['υψηλησ', 'θερμικησ', 'επεξεργασιασ'], ['υψηλησ', 'παστεριωσησ'], ['μακρασ', 'διαρκειασ'], ['στοματικο', 'διαλυμα']];

/** The parts of a name that may be left out, as [from, to): words that only say the kind. The first word, the maker, never. */
function spare(words: string[]): [number, number][] {
  const folded = words.map(foldLook);
  const told = telling(words);
  const out: [number, number][] = [];
  let kindSeen = KIND.test(folded[0]) || folded[0] in KIND_FIRST;
  for (let i = 1; i < words.length; i++) {
    const f = folded[i];
    const phrase = PHRASES.find((p) => p.every((w, j) => folded[i + j] === w));
    if (phrase) {
      out.push([i, i + phrase.length]);
      i += phrase.length - 1;
      continue;
    }
    const tasteNext = BEFORE_TASTE.test(folded[i - 1]);
    const kind = KIND.test(f)
      || (f in KIND_FIRST && !kindSeen && i <= KIND_FIRST[f])
      // A softener is «συμπυκνωμένο» as they all are; milk is another milk.
      || (f === 'συμπυκνωμενο' && folded.includes('μαλακτικο'));
    if (kind && !tasteNext && !told.has(i)) out.push([i, i + 1]);
    if (kind) kindSeen = true;
  }
  return out;
}

/** The name an offer's card shows. */
export const titleOf = (d: { title: string | null; name: string }) => withoutNappyNo(d.title || d.name);
/** The same for a list of offers, by the name their cards show. */
export const dealsApart = (deals: readonly { id: string; title: string | null; name: string }[]) =>
  tellApart(deals.map((d) => ({ id: d.id, name: titleOf(d) })));

// «Κρέμα Ημέρας» / «Κρέμα Προσώπου Ημέρας», «Family Πλήρες» / «Family Αγελαδινό Πλήρες»: the same.
const SAYS_NOTHING = /^(?:προσωπου|αγελαδινο|αγελαδοσ)$/;
// In things that are not eaten a Latin word is the maker's line («Total Active
// Prevention»), never a taste: it may give way too, with a «…» in its place.
const NOT_FOOD = /^(?:απορρυπαντικο|μαλακτικο|καθαριστικο|αποσμητικο|σαμπουαν|αφρολουτρο|αφροντουσ|κρεμοσαπουνο|οδοντοκρεμα|οδοντοβουρτσα|ξυραφακια|προφυλακτικα|σερβιετεσ|σερβιετακια|πανεσ|μωρομαντηλα|μαντηλακια|βαφη|προσωπου|ντεμακιγιαζ|μαλλιων)$/;
const LATIN = /^[a-z][a-z'’\-]+$/i;

/**
 * The name for a card whose text must `fit` (the card knows its width): as it is
 * when the words of `at` are seen, else without as many of the words that only
 * say the kind as it takes, the nearest to them first. `line`: the words of the
 * maker's line may go as well (see NOT_FOOD). Null: it cannot be done.
 */
export function nameThatTells(name: string, at: readonly number[], fits: (text: string) => boolean, line = false): string | null {
  const words = splitWords(name);
  if (line && !words.some((w) => NOT_FOOD.test(foldWord(w)))) return null;
  const told = telling(words);
  const kinds = spare(words);
  const lines = new Set(line ? words.flatMap((w, i) => (i >= 2 && LATIN.test(w) && !told.has(i) && !at.includes(i) ? [i] : [])) : []);
  // The kind goes first, then the line: «Colgate Total Active … Fresh Mint».
  const parts = [...[...lines].map((i): [number, number] => [i, i + 1]), ...kinds];
  const without = (gone: [number, number][], to: number) => {
    const out: string[] = [];
    for (let i = 0; i < to; i++) {
      if (!gone.some(([a, b]) => i >= a && i < b)) out.push(words[i]);
      else if (lines.has(i) && out.at(-1) !== '…') out.push('…');
    }
    return out.join(' ');
  };
  const last = at[at.length - 1];
  const mine = parts.filter(([a, b]) => a <= last && (SAYS_NOTHING.test(foldLook(words[a])) || !at.some((x) => x >= a && x < b))).reverse();
  for (let k = 0; k <= mine.length; k++) {
    if (!fits(without(mine.slice(0, k), last + 1))) continue;
    const out = without(mine.slice(0, k), words.length);
    if (out.includes(' ')) return out;
  }
  return null;
}

// Words that say what the word beside them has said, in a name too long for its card:
// «Απορρυπαντικό [Πλυντηρίου] Ρούχων», «Μαλακτικό [Ρούχων] [Συμπυκνωμένο]». Half of
// the names in the lists lost their end, which is the scent, the taste or the fat
// («SOUPLINE Μαλακτικό Ρούχων …», persona test r11, 2027-01-01). Never the kind itself,
// and nothing that could be another product: «Πλυντηρίου Πιάτων» is not for the sink.
const EMPTY: [RegExp, RegExp][] = [
  [/^πλυντηριου$/, /(?:^| )(?:απορρυπαντικο|υγρο|σκονη|τζελ|gel) πλυντηριου (?:υγρο |σκονη |τζελ |gel )?ρουχων|(?:ταμπλετεσ|καψουλεσ|caps|tabs) πλυντηριου πιατων/],
  [/^ρουχων$/, /(?:^| )μαλακτικο (?:συμπυκνωμενο )?ρουχων/],
  [/^συμπυκνωμενο$/, /συμπυκνωμενο μαλακτικο|μαλακτικο (?:ρουχων )?συμπυκνωμενο/],
  [/^μαλλιων$/, /(?:βαφη|σαμπουαν|conditioner|λακ) μαλλιων/],
  [/^σωματοσ$/, /(?:αφρολουτρο|αφροντουσ) σωματοσ/],
  [/^προσωπου$/, /κρεμα προσωπου (?:ημερασ|νυκτασ|νυχτασ)/],
  [/^(?:αγελαδινο|αγελαδοσ)$/, /(?:γαλα|family) (?:.* )?(?:αγελαδινο|αγελαδοσ)/],
  // «Υγρό Ρούχων», «Σκόνη Ρούχων», «Υγρό Πιάτων»: what people call them. Last of all.
  [/^απορρυπαντικο$/, /(?:υγρο|σκονη|τζελ|gel) απορρυπαντικο (?:πλυντηριου )?(?:ρουχων|πιατων)|απορρυπαντικο (?:πλυντηριου )?(?:(?:υγρο|σκονη|τζελ|gel) )?(?:ρουχων|πιατων) ?(?:υγρο|σκονη|τζελ|gel)?/],
];
const FORM = /^(?:υγρο|σκονη|τζελ|gel)$/;
const FORM_LAST = /(?<!\S)((?:Πλυντηρ[ίι]ου\s)?(?:Ρο[ύυ]χων|Πι[άα]των))\s(Υγρ[όο]|Σκ[όο]νη|Τζελ|Gel)(?!\S)/iu;
/** The places of the words an over-long name can do without, in the order they go. */
function empty(words: string[]): [number, number][] {
  const folded = words.map(foldLook);
  const out: { at: [number, number]; turn: number }[] = [];
  for (let i = 1; i < words.length; i++) {
    const phrase = PHRASES.slice(0, 3).find((p) => p.every((w, j) => folded[i + j] === w));
    if (phrase) out.push({ at: [i, i + phrase.length], turn: -1 });
    // The word in its place: two before it, four behind.
    const near = folded.slice(Math.max(0, i - 2), i + 5).join(' ');
    EMPTY.forEach(([word, place], turn) => {
      if (word.test(folded[i]) && place.test(near) && (folded[i] !== 'απορρυπαντικο' || folded.some((w) => FORM.test(w)))) out.push({ at: [i, i + 1], turn });
    });
  }
  return out.sort((a, b) => a.turn - b.turn).map((x) => x.at);
}

/** The whole name, for a card it does not fit: without the words that say nothing, then a little smaller. */
function wholeName(name: string, { width, base, min, lines }: { width: number; base: number; min: number; lines: number }): { text: string; size: number } | null {
  if (!(width > 0) || linesAt(name, width, base) <= lines) return null;
  const words = splitWords(name);
  const gone = empty(words);
  const without = (k: number) => {
    const out = words.filter((_, i) => !gone.slice(0, k).some(([a, b]) => i >= a && i < b)).join(' ');
    // «SKIP Απορρυπαντικό Ρούχων Υγρό …» is the «Υγρό Ρούχων» of every shelf.
    return /απορρυπαντικ/i.test(out.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) ? out : out.replace(FORM_LAST, '$2 $1');
  };
  const sized = (text: string, size: number) => ({ text, size: Math.min(size, fitFontSize(text, width, size, 'regular', min / size)) });
  for (let k = 1; k <= gone.length; k++) if (linesAt(without(k), width, base) <= lines) return sized(without(k), base);
  const short = without(gone.length);
  for (let size = base - 1; size >= Math.max(min, base - SMALLER); size -= 1) if (linesAt(short, width, size) <= lines) return sized(short, size);
  return gone.length ? sized(short, base) : null;
}
const SMALLER = 1;

/**
 * The name of one card and how big it is written. `base` is its size when
 * nothing has to change; a name that reads like another one's may also be
 * written smaller, never under `min`.
 */
export function cardName(
  name: string,
  at: readonly number[] | undefined,
  { width, base, min, lines }: { width: number; base: number; min: number; lines: number },
): { text: string; size: number } {
  const plain = wholeName(name, { width, base, min, lines }) ?? { text: name, size: fitFontSize(name, width, base, 'regular', min / base) };
  if (!at?.length || !(width > 0)) return plain;
  // Every place where it parts from another one; if they do not all fit, the first ones. Before
  // those, without the places inside «Υψηλής Παστερίωσης»: of two Νουνού Family side by side what
  // matters is «Πλήρες» and «Ελαφρύ», and both were cut for it (persona test r11, Θανάσης).
  const folded = splitWords(name).map(foldLook);
  const inPhrase = (x: number) => PHRASES.slice(0, 3).some((p) => p.some((_, j) => x >= j && p.every((w, k) => folded[x - j + k] === w)));
  const outside = at.filter((x) => !inPhrase(x));
  const tries = Array.from({ length: at.length }, (_, k) => at.slice(0, at.length - k));
  if (outside.length > 0 && outside.length < at.length) tries.splice(1, 0, outside);
  for (const places of tries) {
    for (const line of [false, true]) {
      // Two steps smaller at most: a name is read by someone of seventy.
      for (let size = base; size >= Math.max(min, base - 2); size -= 1) {
        const text = nameThatTells(name, places, (t) => linesAt(t, width, size) <= lines, line);
        if (text !== null) return { text, size: Math.min(size, fitFontSize(text, width, size, 'regular', min / size)) };
      }
    }
  }
  return plain;
}

// «Νο4», «No5+», «Μέγεθος 1»: what a parent looks for first, and it stands at the
// end of a long name («PAMPERS Πάνες Μωρού Premium …»).
const NAPPY = /πανεσ|πανα|βρακακι|pants|diaper/;
const NAPPY_NO = /(?:^|\s)(?:[nν][oοόό]?|μ[εέ]γεθος)\s*\.?\s*(\d(?:\s*-\s*\d)?\+?)(?!\d|[.,]\d)/iu;
const nappyNo = (name: string) => (NAPPY.test(name.toLocaleLowerCase('el').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ς/g, 'σ')) ? name.normalize('NFC').match(NAPPY_NO) : null);
/** The size under a card's name: for nappies with their number first, «Νο4, 50τεμ.». */
export function sizeLine(name: string, size: string | null | undefined): string {
  const no = nappyNo(name)?.[1];
  return no ? [`Νο${no.replace(/\s/g, '')}`, size].filter(Boolean).join(', ') : size ?? '';
}
/** The name over that line, which says the number already. */
export function withoutNappyNo(name: string): string {
  const m = nappyNo(name);
  const out = m ? name.normalize('NFC').replace(m[0], ' ').replace(/\s+/g, ' ').trim() : name;
  return out.split(' ').length >= 2 ? out : name;
}
