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

/** items: [{ code, name, prices: [what it asks today or asked this month] }] */
export function indexShop(items) {
  const count = new Map();
  const entries = items.map((item) => { const words = wordsOf(item.name); for (const w of words) count.set(w, (count.get(w) ?? 0) + 1); return { item, words, shapes: new Set(words.map(shapeOf)), size: parseName(item.name).size }; });
  // The rarer a word is in the shop, the more it says.
  const weight = (w) => (QUIET.has(w) ? 0.15 : Math.log(items.length / (1 + (count.get(w) ?? 0))));
  const byWord = new Map(); // first letters → entries: only those can share a word
  for (const e of entries) for (const w of e.words) for (const k of new Set([w.slice(0, 4), shapeOf(w).slice(0, 4)])) (byWord.get(k) ?? byWord.set(k, new Set()).get(k)).add(e);
  return { entries, weight, byWord, proven: indexItems(items) };
}

const HAS_SIZE = /\d\s?(?:g|gr|kg|ml|cl|l|lt|γρ|κιλ|λίτ|τεμ|φέτες)\.?(?!\p{L})/iu;
const has = (word, entry) => entry.words.some((w) => near(word, w)) || entry.shapes.has(shapeOf(word));

/** offer: { lines, per: 'one' | 'kilo', price, one, oldPrice } → { state, item?, why, near: [{ name, share, price }] } */
export function onSite(offer, shop) {
  const exact = findItem(offer, shop.proven);
  if (exact.item) return { state: 'online', item: exact.item, why: 'same name, size and price', near: [] };
  const text = offer.lines.join(' ');
  const words = wordsOf(text).filter((w) => !/^(?:γρ|ml|λιτ|τεμ|μεζ|κιλα|κιλο|gr|kg|cl|lt)$/.test(w));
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
