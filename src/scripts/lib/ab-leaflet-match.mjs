// Which item of ab.gr is this offer of ΑΒ's leaflet? (2026-12-23)
//
// The leaflet prints no item codes, but ab.gr's own catalogue has the same
// item, usually with the same words. Three facts have to agree before the two
// are called one: the PRICE to the cent (what ab.gr asks today is the leaflet's
// price, or the old price it strikes out), the SIZE, and the WORDS of the name.
// When two items fit equally well («AJAX γιορτή λουλουδιών» comes in five
// scents) there is no answer: the offer then keeps the leaflet's own name.
//
// First run, leaflet 14/12–02/01, every pair looked at by eye: see the tests.
//
// Pure: no database, no internet.
import { compareSizes, foldText, parseName } from '../../lib/product-linker.ts';

// The same thing said in two ways by the leaflet and by the site.
const SAME = [
  ['πατατακια', 'τσιπς'], ['αφροντους', 'αφρολουτρο'], ['drink', 'ποτο'], ['energy', 'ενεργειακο'],
  ['lemon', 'λεμονι'], ['ντοματα', 'τοματα'], ['κοκαλο', 'οστου'], ['οστο', 'οστου'], ['χωρις', 'ανευ'],
  ['φρεσκο', 'νωπο'], ['φρεσκια', 'νωπο'], ['φρεσκος', 'νωπο'], ['φρεσκα', 'νωπο'], ['νωπη', 'νωπο'], ['νωπος', 'νωπο'], ['νωπα', 'νωπο'],
];
// Words of ab.gr that set no item apart from its brothers: the box it comes in,
// ΑΒ's own labels, and «classic», which is what a name without a flavour means.
const SAYS_NOTHING = `αναψυκτικο δοχειο σκαφακι νωπο συσκευασμενο συσκευασμενη εισαγωγης αλεσης ζωμου τυρι ποτο
  κλασικο κλασικη κλασικος classic original originale regular plain sq squeeze the τηε toast τοστ
  αβ ab επιλογη exclusive κοντα γη fresh pack ελλαδας ελλαδος λιπαρα προιον
  αγελαδινο υψηλης θερμικης επεξεργασιας παστεριωσης`;

const wordsOf = (text) => {
  const tidy = String(text ?? '')
    .replace(/\(?\s*\d\s*\+\s*\d\s*(?:τεμ\.?)?\s*δ[ώω]ρο\s*\)?/giu, ' ') // «(5+1 τεμ. ΔΩΡΟ)»
    .replace(/\d+(?:[.,]\d+)?\s*m[²2](?![a-z\d])/gi, ' ')
    .replace(/(\d)\s*φ[ύυ]λλ\p{L}*/giu, '$1 φύλλα')
    .replace(/(?<!\p{L})(?:ν[οό]|no)\.?\s*(?=\d)/giu, ' ');
  return new Map(parseName(tidy).tokens.map((t) => [t.key, t.word]));
};
const keyOf = (word) => parseName(word).tokens[0]?.key ?? word;
const twin = new Map(SAME.map(([a, b]) => [keyOf(a), keyOf(b)]));
const meaning = (key) => twin.get(key) ?? key;
const quiet = new Set(SAYS_NOTHING.split(/\s+/).map((w) => meaning(keyOf(w))));

// «αμυγδάλου» and «αμύγδαλο»: one long stem, only the ending differs.
function sameWord(a, b) {
  if (meaning(a) === meaning(b)) return true;
  if (/\d/.test(a + b) || Math.min(a.length, b.length) < 4) return false;
  let n = 0;
  while (n < a.length && a[n] === b[n]) n++;
  return n >= 4 && n >= Math.max(a.length, b.length) - 3;
}

// Greek and Latin capitals that are drawn the same: «NOYNOY» is «ΝΟΥΝΟΥ».
const DRAWN = { Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X' };
const drawn = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/[ΑΒΕΖΗΙΚΜΝΟΡΤΥΧ]/g, (c) => DRAWN[c]).replace(/[^\p{L}\p{N}]+/gu, '');

/** Kilos of a loose item: ab.gr writes «Χοιρινή Σπάλα … ~900 γρ» and asks for the price of that pack. */
export function looseWeight(name) {
  const m = String(name ?? '').match(/~\s*(\d+(?:[.,]\d+)?)\s*(γρ|gr|g|κιλ|kg)/i);
  if (!m) return null;
  const v = Number(m[1].replace(',', '.'));
  return /^(?:κιλ|kg)$/i.test(m[2]) ? v : v / 1000;
}

/** ab.gr's items, ready to be asked. `prices`: what it asks for one today (shelf price, offer price). */
export function indexItems(items) {
  return items.map((item) => {
    const name = item.name.replace(/\s*~.*$/, '');
    return { item, words: wordsOf(name), size: parseName(name).size, drawn: drawn(name), kilos: looseWeight(item.name) };
  });
}

const cents = (a, b) => a != null && b != null && Math.abs(a - b) < 0.0101;

// 'now': ab.gr asks the leaflet's price. 'old': it asks the price the leaflet strikes out.
function priceProof(offer, entry) {
  const asked = entry.item.prices.filter((p) => p > 0);
  if (offer.per === 'kilo') {
    if (!entry.kilos) return null;
    // The price of the pack is rounded to a cent, so is the price per kilo.
    const fits = (perKilo) => perKilo != null && asked.some((p) => Math.abs(p / entry.kilos - perKilo) <= 0.006 + 0.006 / entry.kilos);
    return fits(offer.price) ? 'now' : fits(offer.oldPrice) ? 'old' : null;
  }
  if (entry.kilos) return null;
  return asked.some((p) => cents(p, offer.one)) ? 'now' : asked.some((p) => cents(p, offer.oldPrice)) ? 'old' : null;
}

/**
 * offer: { lines, per, price, one, oldPrice } — `one` is the price of one piece.
 * → { item, proof, missing, extra } or { item: null, why, near }
 */
export function findItem(offer, index) {
  const name = offer.lines.join(' ');
  const wanted = [...wordsOf(name)];
  const size = parseName(name).size;
  const maker = [...wordsOf(offer.lines[0]).keys()];
  // «zero και regular», «ελιά ή σπάλα»: both words must be there, or it is one of two products.
  const either = offer.lines.filter((l) => /\s(?:και|ή)\s/i.test(l)).flatMap((l) => [...wordsOf(l).keys()]);
  const fits = [];
  for (const entry of index) {
    const proof = priceProof(offer, entry);
    if (!proof) continue;
    const sizes = offer.per === 'kilo' ? 'same' : compareSizes(size, entry.size);
    if (sizes === 'conflict') continue;
    const own = [...entry.words.keys()];
    const found = ([key, word]) => own.some((k) => sameWord(key, k)) || (word.length >= 5 && entry.drawn.includes(drawn(word)));
    const absent = wanted.filter((w) => !found(w));
    const missing = absent.filter(([key]) => !quiet.has(meaning(key)));
    if (wanted.length - missing.length < 2 * missing.length || absent.length === wanted.length) continue;
    if (missing.some(([key]) => maker.includes(key))) continue;
    if (offer.per !== 'kilo' && absent.some(([key]) => either.includes(key))) continue;
    const extra = [...entry.words].filter(([key, word]) => !quiet.has(meaning(key))
      && !wanted.some(([k, w]) => sameWord(k, key) || (w.length >= 5 && drawn(w).includes(drawn(word))))).map(([, word]) => word);
    fits.push({ item: entry.item, proof, sizes, missing: missing.map(([, word]) => word), extra, absent: absent.length });
  }
  fits.sort((a, b) => a.missing.length - b.missing.length || a.extra.length - b.extra.length || a.absent - b.absent || a.item.name.length - b.item.name.length);
  const [best, ...others] = fits;
  if (!best) return { item: null, why: 'nothing on ab.gr with this name, size and price', near: [] };
  const near = fits.slice(0, 4).map((f) => f.item.name);
  const rivals = others.filter((f) => f.missing.length === best.missing.length);
  if (best.missing.length && best.extra.length) return { item: null, why: `ab.gr says «${best.extra.join(' ')}», the leaflet «${best.missing.join(' ')}»`, near };
  if (best.sizes !== 'same' && (best.missing.length || rivals.length)) return { item: null, why: 'no size to compare', near };
  // The plain one among its flavours: everything it says, all the others say too
  // (the same words again are the same thing in another box).
  if (!rivals.every((r) => best.extra.every((w) => r.extra.includes(w)))) return { item: null, why: `${rivals.length + 1} items of ab.gr fit`, near };
  return { item: best.item, proof: best.proof, missing: best.missing, extra: best.extra };
}

/** For tests and reports: the folded name, to tell two printed names apart. */
export const plainName = (text) => foldText(text).replace(/[^a-z0-9α-ω]+/g, ' ').trim();
