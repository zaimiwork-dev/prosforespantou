// From what was read on a picture leaflet (Μασούτης) to the offers the app shows (2026-12-31).
//
// lib/paper-page says what is printed, lib/paper-online whether the store's own site has it.
// This file keeps only what is certain, says why the rest is left out, and writes the offer:
//   - an item of the site keeps the site's price: nothing is added for it;
//   - a price needs a proof: price ÷ size is the printed price per kilo, or the old price less
//     the printed percentage is the new one, or two different readers say the same number and
//     it stands in the middle of its circle;
//   - a name needs every word known or read the same way by most readings;
//   - a price for several packs, an offer «με 2 τεμ.» and a whole range («όλα τα …») are not
//     the price of one thing: left out;
//   - «Σε επιλεγμένα καταστήματα» is always on the card;
//   - days are those printed over that part of the page, else the leaflet's own.
//
// Pure: no database, no internet.
import crypto from 'node:crypto';
import { PER_KILO_NOTE, withUnitNote } from '../../lib/offer-unit.ts';
import { foldText } from '../../lib/product-linker.ts';
import { plainName } from './ab-leaflet-match.mjs';
import { daysToTimes } from './paper-leaflet.mjs';
import { onSite } from './paper-online.mjs';

/** No item code is printed: one from the words, the same as long as the leaflet prints the same ones. */
export const OWN_CODE = 'msp-';
export const paperCode = (name) => `${OWN_CODE}${crypto.createHash('sha1').update(plainName(name)).digest('hex').slice(0, 12)}`;

const RANGE = /(?<!\p{L})(?:όλα|ολα|όλη|όλες|όλοι|όλους)(?!\p{L})/iu;
const IN_CIRCLE = 0.35; // red share of the box of a price that stands in a red circle
const CENTRED = 14; // pixels: a price that lost its first digit stands further off the middle

/** Why this printed offer cannot be used, null when it is certain. known(word): do the stores use it? */
export function doubtIn(item, known) {
  if (!item.text) return 'no name was read';
  if (!item.sure) return 'the price is not certain';
  if (item.proof === false) return 'price ÷ size is not the printed price per kilo';
  const proven = Boolean(item.proof || item.old);
  const inPlace = item.disc.red > IN_CIRCLE && Math.abs(item.disc.left - item.disc.right) <= CENTRED;
  if (!proven && !(inPlace && item.english)) return 'nothing proves the price';
  if (!item.mutual && !item.proof) return 'the name may belong to another price';
  if (item.unsure.length || item.holes) return 'a word of the name is not certain';
  if (item.lost?.length) return 'a word beside the name was not read well';
  if (item.figures.length && !item.proof) return 'a number in the name is not certain';
  if (item.packs > 1 || item.marks.some((m) => m === 'many' || /\d\s?\+\s?\d/.test(m))) return 'the price is for more than one';
  if (RANGE.test(item.text)) return 'the price is for a whole range';
  if ((item.text.match(/\p{L}{3,}/gu) ?? []).filter(known).length < 2) return 'hardly a name';
  if (item.dates && !item.dates.sure) return 'its days are not certain';
  if (item.maybeSomeShops) return 'it may be sold in some shops only';
  return null;
}

const AMOUNT = /\d\s?(?:γρ|gr?|κιλ|kg|ml|cl|lt?|λ[ίι]?τ|τεμ|φύλλ|μεζ|κάψ|πλύσ)\.?(?!\p{L})/iu;
const BAKED = /μελομακαρον|κουραμπιε|μπισκοτ|κουλουρ|τσουρεκ|βασιλοπιτ|παξιμαδ|ψωμι|κεικ|γλυκισμα|μπακλαβ/;
/**
 * What lib/dm-shelves asks about a printed item to find its shelf in the app: by the kilo it
 * comes from a counter (or the oven), and what says no amount is a toy or a plate, not food.
 */
export const toShelve = (item, page) => {
  const kilo = item.marks.includes('kilo'); const baked = kilo && BAKED.test(foldText(item.text));
  return { name: item.text, also: null, page, brand: item.text.match(/(?<!\p{L})\p{Lu}[\p{Lu}'’.-]+(?:\s\p{Lu}[\p{Lu}'’.-]+)*(?!\p{L})/u)?.[0] ?? null, loose: kilo && !baked, baked, noAmount: !kilo && !AMOUNT.test(item.text) };
};
const SOME_SHOPS = 'Επιλεγμένα καταστήματα'; // 22 letters: fits a sticker (lib/sticker)

/**
 * leaflets: what paper-read kept ({ id, from, to, pages }). shop: indexShop(the site's items).
 * known(word): lexicon.known.
 * → { items, left, later, onWeb }: today's offers for ingestOffers, what was left out and why,
 * how many begin later or are over, how many the site has itself.
 */
export function toItems(leaflets, { shop, known, now }) {
  const items = new Map();
  const left = [];
  const twoPrices = new Set();
  let later = 0;
  let onWeb = 0;
  for (const leaflet of leaflets) for (const { page, items: printed } of leaflet.pages) for (const i of printed) {
    const leave = (why) => left.push({ leaflet: leaflet.id, page, name: i.text, price: i.price / 100, why });
    const doubt = doubtIn(i, known);
    if (doubt) { leave(doubt); continue; }
    const { from, to } = i.dates ?? leaflet;
    if (from < leaflet.from || to > leaflet.to || from > to) { leave(`its days ${from} to ${to} are not among the leaflet's`); continue; }
    const { validFrom, validUntil } = daysToTimes(from, to);
    if (validFrom > now || validUntil < now) { later++; continue; }
    const kilo = i.marks.includes('kilo');
    const price = i.price / 100;
    const there = onSite({ lines: i.lines, per: kilo ? 'kilo' : 'one', price, one: price, oldPrice: i.old ? i.old / 100 : null }, shop);
    if (there.state === 'online') { onWeb++; continue; }
    if (there.state !== 'absent') { leave(`the site may have it: ${there.near[0]?.name ?? there.why}`); continue; }

    const code = paperCode(i.text);
    const same = items.get(code);
    if (same && same.price !== price) twoPrices.add(code);
    if (same && same.validUntil >= validUntil.toISOString()) continue; // printed on two pages
    const old = i.old ? i.old / 100 : null;
    const onSticker = i.someShops && !old && !kilo;
    items.set(code, {
      name: i.someShops && !onSticker ? `${i.text} (σε επιλεγμένα καταστήματα)` : i.text,
      price,
      originalPrice: old,
      chainItemcode: code,
      category: null,
      validFrom: validFrom.toISOString(),
      validUntil: validUntil.toISOString(),
      description: kilo ? withUnitNote(null, PER_KILO_NOTE) : onSticker ? SOME_SHOPS : null,
      offerType: old ? 'strikethrough' : 'mono',
      printed: { leaflet: leaflet.id, page, name: i.text, kilo, item: i },
    });
  }
  for (const code of twoPrices) {
    const { price, printed } = items.get(code);
    items.delete(code);
    left.push({ leaflet: printed.leaflet, page: printed.page, name: printed.name, price, why: 'printed twice with two prices' });
  }
  return { items: [...items.values()], left, later, onWeb };
}
