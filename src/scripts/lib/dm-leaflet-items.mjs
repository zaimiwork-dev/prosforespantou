// From what Discount Markt's leaflet prints to the offers the app shows (2026-12-23).
//
// lib/dm-leaflet-page reads a page, this file decides what a shopper sees. What
// the leaflet does not say for certain is left out with its reason:
//   - an offer holds on the days printed at the top of its page; a page without
//     days has those of the page it lies open beside. Only offers of today are
//     shown: next week's leaflet is online days before it begins, and the first
//     time that happened (2026-12-23) it replaced the 252 offers still running;
//   - the leaflet prints the price per kilo too: a price that does not agree
//     with it is a misprint, and we cannot know which of the two is right;
//   - the store prints no item codes: the code is made of the words, and an item
//     the app already knows by the same words keeps the code it has.
//
// Pure: no database, no internet.
import crypto from 'node:crypto';
import { PER_KILO_NOTE, withUnitNote } from '../../lib/offer-unit.ts';
import { foldText } from '../../lib/product-linker.ts';
import { athensTime } from './athens-dates.mjs';
import { pairCards } from './dm-site.mjs';
import { giftOf, priceFitsSize, sizesOf } from './dm-leaflet-page.mjs';
import { keyOf, oneAlphabet, tidy, wordsOf } from './dm-words.mjs';

const DAY = 864e5;
const WEEK = ['κυριακη', 'δευτερα', 'τριτη', 'τεταρτη', 'πεμπτη', 'παρασκευη', 'σαββατο'];

// «31/12» → that day in the year that puts it nearest to today, or null when it
// is no day, or not the weekday printed before it.
function dayOf({ day, date }, now) {
  const [d, m] = date.split('/').map(Number);
  const near = [-1, 0, 1].map((k) => new Date(Date.UTC(now.getUTCFullYear() + k, m - 1, d)))
    .filter((t) => t.getUTCMonth() === m - 1 && t.getUTCDate() === d)
    .sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0];
  return near && (!day || WEEK[near.getUTCDay()] === day) ? near : null;
}

/**
 * The periods a page's printed days make (printedDays of lib/dm-leaflet-page):
 * «από … έως …» is one, a list of days is one for every row of days that follow
 * each other («Σάββατο 19/12 και Πέμπτη 24/12» is two). Null when it is not clear.
 */
export function periodsOf(printed, now) {
  const days = printed?.days.map((d) => dayOf(d, now));
  if (!days?.length || days.some((d) => !d)) return null;
  const rows = [];
  if (printed.range) {
    if (days.length !== 2 || days[1] < days[0] || days[1] - days[0] > 40 * DAY) return null;
    rows.push([days[0], days[1]]);
  } else {
    for (const d of days.sort((a, b) => a - b)) {
      const row = rows.at(-1);
      if (row && d - row[1] <= DAY) row[1] = d;
      else rows.push([d, d]);
    }
  }
  const at = (t, ...time) => athensTime(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate(), ...time).toISOString();
  return rows.map(([a, b]) => ({ validFrom: at(a), validUntil: at(b, 23, 59, 59) }));
}

/** An open leaflet shows pages 2-3, 4-5, … side by side; the covers stand alone. */
export const facingPage = (no, count) => {
  const other = no % 2 ? no - 1 : no + 1;
  return no > 1 && other > 1 && other < count && no < count ? other : null;
};

// ---- names -----------------------------------------------------------------

const AMOUNT = String.raw`\d+(?:[.,]\d+)?`;
const UNIT = String.raw`(?:κιλ[άαόο]?|kg|γρ|gr|λίτρα|λιτ|lt|ml|μέτρα|τεμ|μεζ|ρολά|φύλλα)(?!\p{L})\.?`;
const SIZE = String.raw`(?:${AMOUNT}\s?[x×–-]\s?)?${AMOUNT}\s?${UNIT}`;
// «380γρ 2τεμ (760γρ)», «90-100γρ», at the end of the printed name.
const SIZE_AT_END = new RegExp(String.raw`((?:\s*\(?${SIZE}\)?)+)$`, 'iu');
const GIFT = /\s*\d\s*\+\s*\d\s*δ[ώω]ρο/iu;
const CHOICES = 40; // letters of a line that is one kind, not a sentence about the item
const WHAT_IT_IS = 65; // … when the name is one word: «Κλέφτικο • χοιρινή πανσέτα και μπούτι με …»
const FOR_USE = /^(?:ιδανικ|κατ[άα]λληλ)/i;
const DRAINED = /στραγγι\S+ β[άα]ρος/i;

// «κλασικά 230γρ / Protein 180γρ» → «κλασικά / Protein» and «180-230γρ»: a card
// has one place for the size, at the end.
const ONE_OF = new RegExp(String.raw`\s*(${AMOUNT})\s?(γρ|ml)$`, 'iu');
function sizesApart(text) {
  const choices = text.split(/\s*\/\s*/);
  const sizes = choices.map((c) => c.match(ONE_OF));
  if (choices.length < 2 || sizes.some((m) => !m || m[2] !== sizes[0][2])) return null;
  const amounts = sizes.map((m) => Number(m[1].replace(',', '.'))).sort((a, b) => a - b);
  return { text: choices.map((c) => c.replace(ONE_OF, '')).join(' / '), size: amounts[0] === amounts.at(-1) ? `${amounts[0]}${sizes[0][2]}` : `${amounts[0]}-${amounts.at(-1)}${sizes[0][2]}` };
}

// «250γρ 3τεμ» does not say whether three weigh 250 or 750. The printed price
// per kilo does: → «3x250γρ», which the app counts right.
const PACKS = new RegExp(String.raw`^(${AMOUNT})\s?(γρ|ml|κιλ|λιτ|lt)\s+(\d+)\s?τεμ(?:\s*\([^)]*\))?$`, 'iu');
function packsOf(size, o) {
  const [, amount, unit, packs] = size.match(PACKS) ?? [];
  if (!packs || o.per !== 'one' || !['kilo', 'litre'].includes(o.unit?.per)) return size;
  const one = sizesOf(`${amount}${unit}`)[0].amount;
  return Math.abs(o.price / (one * packs) / o.unit.value - 1) < 0.02 ? `${packs}x${amount}${unit}` : size;
}

// The file marks a word cut at the end of a line: «SCHWA-» «RZKOPF».
const CUT = /[\u0002\u00ad]\s*/g;
const together = (lines) => oneAlphabet(tidy(lines.map((l) => l.text).join(' ').replace(CUT, '')));

/** An offer's printed words as { name, kinds, size, gift, details, printed }. */
export function partsOf(o) {
  const all = together(o.lines.filter((l) => !l.kind));
  const whole = all.replace(GIFT, '').replace(/\s*\*+$/, '');
  const choice = sizesApart(whole);
  let size = choice?.size ?? tidy(whole.match(SIZE_AT_END)?.[1] ?? '');
  const name = choice?.text ?? tidy(size ? whole.replace(SIZE_AT_END, '') : whole);
  const points = together(o.lines.filter((l) => l.kind)).split(/\s*•\s*/).filter(Boolean)
    .map((p) => p.replace(/(\p{L})\s*\/\s*(?=\p{L})/gu, '$1 / '));
  // «• μπλε / λευκό», «• προψημένα» are part of what it is; «• αποσπώμενος
  // κάδος για εύκολο καθαρισμό» describes it. Where one name has several prices
  // the last line is the only difference.
  const several = o.shares ? points.at(-1) : null;
  const short = name.includes(' ') ? CHOICES : WHAT_IT_IS;
  const isKind = (p) => p === several || (!o.card && points.length < 3 && !FOR_USE.test(p) && (p.includes('/') || p.length <= short));
  let kinds = points.filter(isKind);
  const details = points.filter((p) => !kinds.includes(p));
  if (!size) {
    kinds = kinds.map((k) => { const apart = sizesApart(k); if (apart) size = apart.size; return apart?.text ?? k; });
  }
  // The store itself counts the olives with their water: so does the card.
  if (o.unit && kinds.some((k) => DRAINED.test(k)) && priceFitsSize({ ...o, lines: [{ text: size }] }) === true) kinds = kinds.filter((k) => !DRAINED.test(k));
  return { name, kinds, size: packsOf(size, o), gift: o.gift ? `${o.gift.pay}+${o.gift.free} Δώρο` : null, details, printed: [all, ...points].join(' ') };
}

// «σε συσκευασία 250γρ» says the size, «σε συσκευασία περίπου 2 κιλών» that the pack weighs about so much.
const PACKED = new RegExp(String.raw`^σε συσκευασία (${SIZE})$`, 'iu');

/** What the card says: maker, name, kinds, size, gift, as the leaflet prints them. */
export function displayName({ name, kinds, size, gift }, { brand = null, per = 'one' } = {}) {
  const packed = kinds.map((k) => k.match(PACKED)?.[1]).find(Boolean);
  const said = kinds.filter((k) => !PACKED.test(k)).join(', ');
  // The app reads «1,5lt», not the leaflet's «1,5λιτ».
  const amount = (size || packed || '').replace(/(\d)\s?λιτ(?!\p{L})\.?/giu, '$1lt');
  let text = tidy([brand, name, said, amount, gift].filter(Boolean).join(' '));
  if (per === 'kilo' && !/το κιλ/i.test(text)) text += ' (το κιλό)';
  if (per === 'portion' && !/μερίδα/i.test(text)) text += ' (η μερίδα)';
  return text;
}

/**
 * «φουρνιστό Μπουγάτσα» → { maker: 'ΦΟΥΡΝΙΣΤΟ', rest: 'Μπουγάτσα' }, for the makers
 * of the list: [{ name, also: [] }]. `maker` is null when the text begins with none.
 */
export function splitMaker(text, makers) {
  const words = tidy(text).split(' ');
  const said = (t) => wordsOf(t).join(''); // «απ' το περιβόλι» is «ΑΠ'ΤΟ ΠΕΡΙΒΟΛΙ»
  let best = null;
  for (const { name, also = [] } of makers) {
    for (const called of [name, ...also]) {
      const wanted = said(called);
      let n = 1;
      while (n < words.length && said(words.slice(0, n).join(' ')).length < wanted.length) n++;
      if (n < words.length && n > (best?.n ?? 0) && said(words.slice(0, n).join(' ')) === wanted) best = { n, name };
    }
  }
  return best ? { maker: best.name, rest: words.slice(best.n).join(' ') } : { maker: null, rest: tidy(text) };
}

/**
 * known: [{ code, name, price, until, seen }], the store's items the app has, each
 * with its last offer. → a function that gives the one with the same words, or
 * null. `makers`: those the leaflet may print only as a picture, so that one of
 * the two names lacks it. The readings of an AI left many items in the app twice;
 * the answer has to be the same one tomorrow, or its offer would begin anew:
 *   - the name the app shows is asked first, for that is what it kept yesterday;
 *   - of two with the same words the one last seen in a leaflet is meant.
 */
export function knownItems(known, makers = [], now = new Date()) {
  const byWords = new Map();
  for (const { code, name, price = null, until = 0, seen = 0 } of known) {
    const { maker, rest } = splitMaker(name, makers);
    const key = keyOf(wordsOf(rest));
    if (!byWords.has(key)) byWords.set(key, []);
    byWords.get(key).push({ code, brand: maker, price, until: Number(new Date(until ?? 0)), seen: Number(new Date(seen ?? 0)) });
  }
  return (parts, brand = null, price = null) => {
    const { name, kinds, details, size } = parts;
    const texts = [displayName(parts), [name, ...kinds, size].join(' '), splitMaker(parts.printed, makers).rest, [name, ...kinds, ...details, size].join(' '), `${name} ${size}`];
    for (const text of texts) {
      const same = (byWords.get(keyOf(wordsOf(text))) ?? []).filter((i) => !brand || !i.brand || i.brand === brand);
      // No maker is printed, but this offer runs since yesterday, and then we knew him.
      const running = brand ? [] : same.filter((i) => i.price === price && i.until >= now);
      // «Βούτυρο αγελάδος 250γρ» of two makers, and the leaflet shows a logo: not ours to guess.
      const found = [running, same.filter((i) => i.brand === brand), same].find((list) => new Set(list.map((i) => i.brand)).size === 1);
      if (found) return found.sort((a, b) => b.seen - a.seen || (a.code < b.code ? -1 : 1))[0];
    }
    return null;
  };
}

/**
 * The store prints no item codes: ours is made of the words, whatever their case,
 * accents and spaces, so that next week's leaflet finds the same item.
 */
export function itemCode({ name, variants, size }) {
  const key = [name, variants, size].map((s) => foldText(String(s ?? '')).replace(/[^a-z0-9α-ω]+/g, '')).join('|');
  return `dm-${crypto.createHash('sha1').update(key).digest('hex').slice(0, 12)}`;
}

// ---- offers ----------------------------------------------------------------

// «ΙΣΧΥΟΥΝ ΓΙΑ ΤΑ ΚΑΤΑΣΤΗΜΑΤΑ ΠΟΥ ΔΙΑΘΕΤΟΥΝ ΦΟΥΡΝΟ» in the 24 letters of a sticker.
const CONDITIONS = [
  [/^τα καταστηματα που διαθετουν φουρνο$/, 'Καταστήματα με φούρνο'],
  [/^τα καταστηματα που διαθετουν τμημα ετοιμου φαγητου$/, 'Όπου έχει έτοιμο φαγητό'],
];
const MAX_STICKER = 24; // lib/sticker
const MAX_PRICE = 500;

const holding = (periods, now) => periods?.find((t) => new Date(t.validFrom) <= now && now <= new Date(t.validUntil)) ?? null;
/** «27/12» to «31/12», as the store's site writes them: is now one of these days? */
export const holdsNow = ({ from, until }, now) => Boolean(from && until
  && holding(periodsOf({ range: true, days: [{ date: from }, { date: until }] }, now), now));
/** Does this card of the store's site hold now? */
export const cardHolds = (card, now) => card.price > 0 && holdsNow(card, now);

/** The site's cards as pages of one offer each, for a day the leaflet itself cannot be read. */
export const pagesOf = (cards) => cards.map((c) => ({
  offers: [{ page: 0, lines: [{ text: c.name }], price: c.price, per: c.per, label: null, oldPrice: c.oldPrice, unit: c.unit, gift: giftOf(c.name), onlyIn: null, card: null, nameBox: [c.id], priceBox: null }],
  left: [],
  days: { range: true, days: [{ date: c.from }, { date: c.until }] },
}));

// «ΦΛΩΡΙΔΗΣ» + «Λουκάνικα» → «ΦΛΩΡΙΔΗΣ λουκάνικα», unless the store writes a
// capital there too («ΕΚΛΕΚΤΟ Ελασσονίτικο»).
function afterMaker(name, card) {
  const first = name.split(' ')[0];
  if (!/^\p{Lu}\p{Ll}/u.test(first) || card?.name.split(' ').includes(first)) return name;
  return first[0].toLocaleLowerCase('el') + name.slice(1);
}

/**
 * leaflets: for each one readPage of every page, in order; cards: the products of
 * the store's offer pages (lib/dm-site). → { items, later, over, left, starts,
 * alone }: the offers of today for ingestOffers, how many printed ones begin later
 * or are over, what was left out and why, the first day that is still to come, and
 * the cards no printed offer was found for. `printed.site` is an item's card.
 */
export function toItems(leaflets, { now, known = [], makers = [], cards = [] }) {
  const left = leaflets.flat().flatMap((p) => p.left.filter((l) => l.price != null).map((l) => ({ page: l.page, price: l.price, name: l.seen ?? '?', why: l.why })));
  const items = new Map();
  const twice = new Set();
  let later = 0;
  let over = 0;
  let starts = null;

  const read = leaflets.flatMap((pages, leaflet) => pages.flatMap((p, i) => {
    const facing = facingPage(i + 1, pages.length);
    const periods = periodsOf(p.days ?? (facing ? pages[facing - 1].days : null), now);
    // One name with several prices: the lines that differ belong to the name.
    const sharing = (o) => p.offers.filter((x) => x.nameBox.join() === o.nameBox.join()).length > 1;
    return p.offers.map((o) => ({ o, leaflet, periods, today: holding(periods, now), parts: partsOf({ ...o, shares: sharing(o) }) }));
  }));
  const today = read.filter((r) => r.today).map((r) => Object.assign(r, { text: displayName(r.parts, { per: r.o.per ?? 'one' }), title: keyOf(wordsOf(r.parts.name)), price: r.o.price }));
  const { pairs, alone, clash, renamed } = pairCards(today, cards.filter((c) => cardHolds(c, now)));
  for (const { offer, card } of renamed) {
    pairs.set(offer, [card]);
    offer.parts = partsOf({ ...offer.o, lines: [{ text: card.name }] });
  }
  // A maker the leaflet left out of its words is printed there as a picture.
  const logos = [...pairs].flatMap(([r, [card]]) => (card.maker && !wordsOf(card.maker).some((w) => wordsOf(r.text).includes(w)) ? [{ name: card.maker }] : []));
  const all = [...makers, ...logos.filter((l, i) => ![...makers, ...logos.slice(0, i)].some((m) => m.name === l.name))];
  const find = knownItems(known, all, now);

  for (const r of read) {
    const { o, periods } = r;
    const card = pairs.get(r)?.[0] ?? null;
    const { maker, rest } = splitMaker(r.parts.name, all);
    const parts = { ...r.parts, name: rest };
    const brand = maker ?? (logos.some((l) => l.name === card?.maker) ? card.maker : null);
    const have = find(parts, brand, o.price);
    const who = brand ?? have?.brand ?? null;
    const name = displayName(who ? { ...parts, name: afterMaker(rest, card) } : parts, { brand: who, per: o.per ?? 'one' });
    const leave = (why) => left.push({ page: o.page, price: o.price, name, why });
    if (!periods) { leave('it is not clear on which days it holds'); continue; }
    if (!o.per) { leave(`what «${o.label}» means is not known`); continue; }
    if (!(o.price > 0) || o.price > MAX_PRICE || !/\p{L}{3}/u.test(parts.name)) { leave('no name or no price'); continue; }
    const other = clash.find((c) => c.offer === r)?.card;
    if (other) { leave(`the store's site has it for ${other.price}`); continue; }
    // A misprint of the leaflet, unless the site says the same price and its own price per kilo fits.
    const proved = card?.unit && priceFitsSize({ price: card.price, per: card.per, unit: card.unit, gift: o.gift, lines: [{ text: card.name }] });
    if (priceFitsSize(o) === false && !proved) { leave(`price ÷ size is not the printed ${o.unit.value} per ${o.unit.per ?? 'kilo'}`); continue; }
    const only = o.onlyIn && CONDITIONS.find(([re]) => re.test(o.onlyIn))?.[1];
    if (o.onlyIn && !only) { leave(`a condition we have no words for: «${o.onlyIn}»`); continue; }

    if (!r.today) {
      const next = periods.find((t) => new Date(t.validFrom) > now);
      if (!next) { over++; continue; }
      later++;
      if (!starts || next.validFrom < starts) starts = next.validFrom;
      continue;
    }
    const code = have?.code ?? itemCode({ name: [brand, parts.name].filter(Boolean).join(' '), variants: parts.kinds.join(' '), size: [parts.size, parts.gift].filter(Boolean).join(' ') });
    const same = items.get(code);
    if (same && same.price !== o.price) twice.add(code);
    if (same && same.validUntil >= r.today.validUntil) continue; // on the cover and inside
    const old = [o.oldPrice, card?.oldPrice].find((p) => p > o.price) ?? null;
    // What describes it stands on the offer's own page; up to 24 letters would
    // be printed on the card like a sticker.
    const details = parts.details.join(' • ');
    const note = only ?? (details.length > MAX_STICKER ? details[0].toLocaleUpperCase('el') + details.slice(1) : null);
    items.set(code, {
      name,
      price: o.price,
      originalPrice: old,
      chainItemcode: code,
      validFrom: r.today.validFrom,
      validUntil: r.today.validUntil,
      description: o.per === 'kilo' ? withUnitNote(note, PER_KILO_NOTE) : note,
      offerType: old ? 'strikethrough' : 'mono',
      printed: { leaflet: r.leaflet, page: o.page, known: Boolean(have), parts, brand: who, unit: o.unit, per: o.per, offer: o, site: card },
    });
  }
  for (const code of twice) {
    const { name, price, printed } = items.get(code);
    items.delete(code);
    left.push({ page: printed.page, name, price, why: 'printed twice with two prices' });
  }
  return { items: [...items.values()], later, over, left, starts, alone };
}
