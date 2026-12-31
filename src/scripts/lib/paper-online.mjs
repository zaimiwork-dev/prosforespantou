// Does the store's own site have this item of its paper leaflet? (2026-12-31)
//
// Μασούτης' site is newer than its paper: of 117 items compared on 24/12, 95 had the same
// price and 22 were cheaper online. So an item the site has keeps the site's price, and only
// what the site does NOT have comes from the paper. Three answers:
//   'online'  the site has it (or its brothers at this very price): nothing to add
//   'absent'  nothing on the site is near it
//   'unclear' something is near it, but it is not certain that it is the same: left out
//
// Pure: no database, no internet.
import { compareSizes, foldText, parseName } from '../../lib/product-linker.ts';
import { findItem, indexItems } from './ab-leaflet-match.mjs';
import { shapeOf } from './paper-words.mjs';

// Words that name the packing or the store's praise, not the thing.
const QUIET = new Set(`με σε και για απο των του τησ το τα η ο οι ή χωρισ χ τεμ τεμαχια συσκευασια γευση γευσεισ νεο φακελοσ φακελακια κουτι δοχειο
  φιαλη βαζο κομματι λιπαρα λιπ λευκο κρασι υγρο ελληνικο ελληνικα ελληνικη νωπο νωπη νωπα the and with of`.split(/\s+/));
const wordsOf = (text) => [...new Set((foldText(text).match(/[\p{L}]{2,}/gu) ?? []).map((w) => w.replace(/ς/g, 'σ')))];
// One stem in two endings, or one drawing in two alphabets.
const near = (a, b) => {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 4) return false;
  let n = 0; while (n < a.length && a[n] === b[n]) n++;
  return n >= 4 && n >= Math.max(a.length, b.length) - 3;
};

// How a word sounds, in Latin letters: KOLIOS and ΚΟΛΙΟΣ, «mozarella» and «mozzarella», «ψυχα» and «ψιχα» are one.
const PAIRS = [[/ου/g, 'u'], [/αι/g, 'e'], [/[εο]ι/g, 'i'], [/μπ/g, 'v'], [/ντ/g, 'd'], [/γκ|γγ/g, 'g'], [/ph/g, 'f'], [/ch/g, 'h'], [/ou/g, 'u'], [/th/g, 'θ']];
const LETTERS = Object.fromEntries([...'αβγδεζηικλμνξοπρσςτυφχψω'].map((g, i) => [g, [...'avgdeziiklmnxoprsstifhqo'][i]]));
const soundOf = (word) => PAIRS.reduce((w, [from, to]) => w.replace(from, to), word).replace(/\p{L}/gu, (l) => LETTERS[l] ?? l).replace(/[byc]/g, (l) => ({ b: 'v', y: 'i', c: 'k' })[l]).replace(/(.)\1+/g, '$1');

const UNIT_WORDS = /^(?:γρ|ml|λιτ|λιτρο|λιτρα|τεμ|μεζ|κιλα|κιλο|gr|kg|cl|lt)$/;
/** items: [{ code, name, prices: [what it asks today or asked this month] }] */
export function indexShop(items) {
  const count = new Map();
  const entries = items.map((item) => { const words = wordsOf(item.name); for (const w of words) count.set(w, (count.get(w) ?? 0) + 1); return { item, words, shapes: new Set(words.map(shapeOf)), sounds: words.map(soundOf), size: parseName(item.name).size }; });
  // The rarer a word is in the shop, the more it says.
  const weight = (w) => (QUIET.has(w) ? 0.15 : Math.log(items.length / (1 + (count.get(w) ?? 0))));
  const byWord = new Map(); // first letters → entries: only those can share a word
  for (const e of entries) for (const w of e.words) for (const k of new Set([w.slice(0, 4), shapeOf(w).slice(0, 4), `~${soundOf(w).slice(0, 4)}`])) (byWord.get(k) ?? byWord.set(k, new Set()).get(k)).add(e);
  return { entries, weight, byWord, proven: indexItems(items) };
}

const HAS_SIZE = /\d\s?(?:g|gr|kg|ml|cl|l|lt|γρ|κιλ|λίτ|τεμ|φέτες)\.?(?!\p{L})/iu;
const has = (word, entry) => entry.words.some((w) => near(word, w)) || entry.shapes.has(shapeOf(word));

/** offer: { lines, per: 'one' | 'kilo', price, one, oldPrice, maker? } → { state, item?, why, near: [{ name, share, price }] } */
export function onSite(offer, shop) {
  const exact = findItem(offer, shop.proven);
  if (exact.item) return { state: 'online', item: exact.item, why: 'same name, size and price', near: [] };
  if (offer.maker) return ofItsMaker(offer, shop);
  const text = offer.lines.join(' ');
  const words = wordsOf(text).filter((w) => !UNIT_WORDS.test(w));
  const size = parseName(text).size;
  const total = words.reduce((n, w) => n + shop.weight(w), 0);
  const seen = new Set(words.flatMap((w) => [w.slice(0, 4), shapeOf(w).slice(0, 4)]).flatMap((k) => [...(shop.byWord.get(k) ?? [])]));
  const found = [...seen].map((e) => {
    const there = words.filter((w) => has(w, e));
    return { e, share: there.reduce((n, w) => n + shop.weight(w), 0) / (total || 1), missing: words.filter((w) => !there.includes(w) && !QUIET.has(w)), sizes: offer.per === 'kilo' ? 'same' : compareSizes(size, e.size), paid: e.item.prices.some((p) => Math.abs(p - offer.one) < 0.011) };
  }).filter((c) => c.share >= 0.34).sort((a, b) => b.share + (b.paid ? 0.3 : 0) - a.share - (a.paid ? 0.3 : 0));
  const fits = found.filter((c) => c.sizes !== 'conflict');
  const list = (cs) => cs.slice(0, 3).map((c) => ({ code: c.e.item.code, name: c.e.item.name, share: +c.share.toFixed(2), prices: [...new Set(c.e.item.prices)].slice(0, 4), sizes: c.sizes }));
  const [best] = fits;
  const kilo = offer.per === 'kilo';
  // By the kilo at the counter is not the pack that hangs on the site; a name without a size, or
  // one that asks this very price, is not such a pack.
  const loose = (c) => !kilo || c.paid || !HAS_SIZE.test(c.e.item.name);
  if (best?.paid && best.share >= 0.6) return { state: 'online', item: best.e.item, why: 'same price, nearly the same name', near: list(fits) };
  if (kilo && fits.length && !fits.some((c) => loose(c) && c.share >= 0.45)) return { state: 'absent', why: 'the site has it only in packs', near: list(fits) };
  const whole = fits.find((c) => loose(c) && c.share >= 0.95 && c.sizes === 'same');
  if (whole) return { state: 'online', item: whole.e.item, why: 'same name and size, another price', near: list(fits) };
  if (fits.some((c) => c.paid && c.share >= 0.34 && c.sizes === 'same')) return { state: 'online', why: 'same price and size, part of the name', near: list(fits.filter((c) => c.paid)) };
  // Not certain that it is another thing: a pack written in another way («27γρ. 3τεμ.», «3x9γρ.»),
  // a name in other words («Crunch Milk 100γρ.», «Nestle Crunch Σοκολάτα Γάλακτος 100γρ.»).
  if (found.some((c) => c.paid && c.share >= 0.45)) return { state: 'unclear', why: 'something near it has this price', near: list(found.filter((c) => c.paid)) };
  if (fits.some((c) => loose(c) && c.share >= (c.sizes === 'same' ? 0.45 : 0.55))) return { state: 'unclear', why: 'something near it is on the site', near: list(fits.filter(loose)) };
  if (found[0]?.share >= 0.95) return { state: 'absent', why: 'the site has it only in another size', near: list(found) };
  return { state: 'absent', why: 'nothing near it on the site', near: list(found) };
}

/**
 * The same question when the paper sets the maker apart («DEWAR’S white label ουίσκι 700ml») and
 * the shop is known to ask the paper's prices (Γαλαξίας: for 131 of 134 items, 31/12/2026). Then
 * the price speaks: this maker's item with this price is probably it, however the shop shortens
 * its name («ΚΑΡΑΜ/ΚΟΣ ΤΟΡΤΙΓΙΕΣ ΜΕΓΑΛΕΣ 6Τ.375ΓΡ.»); one with another price is another thing,
 * unless its name says nearly the same.
 */
function ofItsMaker(offer, shop) {
  const text = offer.lines.join(' '); const kilo = offer.per === 'kilo';
  const maker = wordsOf(offer.maker);
  const all = wordsOf(text).filter((w) => !UNIT_WORDS.test(w));
  const others = all.filter((w) => !maker.includes(w));
  const words = others.length ? others : all;
  const size = parseName(text).size;
  const total = words.reduce((n, w) => n + shop.weight(w), 0) || 1;
  const says = (w, e) => has(w, e) || e.sounds.some((x) => near(soundOf(w), x));
  const short = (w, e) => w.length >= 6 && e.words.some((x) => x.length >= 4 && (w.startsWith(x) || shapeOf(w).startsWith(shapeOf(x))));
  const seen = new Set(all.flatMap((w) => [w.slice(0, 4), shapeOf(w).slice(0, 4), `~${soundOf(w).slice(0, 4)}`]).flatMap((k) => [...(shop.byWord.get(k) ?? [])]));
  const found = [...seen].map((e) => ({
    e, share: words.filter((w) => says(w, e)).reduce((n, w) => n + shop.weight(w), 0) / total, itsMaker: maker.some((w) => says(w, e) || short(w, e)),
    sizes: kilo ? 'same' : compareSizes(size, e.size), paid: e.item.prices.some((p) => Math.abs(p - offer.one) < 0.011),
  })).sort((a, b) => b.itsMaker - a.itsMaker || b.share + (b.paid ? 0.5 : 0) - a.share - (a.paid ? 0.5 : 0));
  const list = (cs) => cs.slice(0, 3).map((c) => ({ code: c.e.item.code, name: c.e.item.name, share: +c.share.toFixed(2), prices: [...new Set(c.e.item.prices)].slice(0, 4), sizes: c.sizes }));
  const mine = found.filter((c) => c.itsMaker);
  // «3x8γρ.» and «3ΤΕΜ 24ΓΡ» look like two sizes: with the same price and the same words they are one.
  const same = mine.find((c) => c.paid && c.share >= 0.6) ?? mine.find((c) => c.share >= 0.95 && c.sizes === 'same' && (!kilo || !HAS_SIZE.test(c.e.item.name)));
  if (same) return { state: 'online', item: same.e.item, why: same.paid ? 'its maker, its price, nearly the same name' : 'same name and size, another price', near: list(mine) };
  // Walnuts of 250 γρ. for 3,50 € on paper, for 3,15 € in the shop: in one size, half the name is enough to doubt.
  const maybe = mine.filter((c) => c.sizes !== 'conflict' && (c.paid || (c.share >= (c.sizes === 'same' && !kilo ? 0.4 : 0.7) && (!kilo || !HAS_SIZE.test(c.e.item.name)))));
  if (maybe.length) return { state: 'unclear', why: 'something near it of the same maker', near: list(maybe) };
  const alike = found.filter((c) => c.paid && c.share >= 0.6);
  if (alike.length) return { state: 'unclear', why: 'something near it has this price', near: list(alike) };
  return { state: 'absent', why: mine.length ? 'the shop has other things of this maker' : 'nothing of this maker is in the shop', near: list(mine) };
}
