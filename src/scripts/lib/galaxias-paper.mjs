// From what Γαλαξίας' leaflet prints to the offers the app shows (2026-12-31).
//
// lib/galaxias-leaflet says what is printed, lib/paper-online whether the store's own shop has
// it. This file keeps only what is certain and says why the rest is left out:
//   - an item of the shop keeps the shop's price: nothing is added for it;
//   - a leaflet counts only while the shop still asks its prices for what both have. The toys of
//     the Christmas leaflet were cut again after the holidays: 11,04 € on paper, 6,36 € in the
//     shop. What only that paper has may have been cut too;
//   - a range («αλεύρι 1 κιλό ή 3x1 κιλό -20%») prints the price of the pictured one: used when
//     price ÷ size says which one that is, left out when it may be one of several kinds;
//   - «Τιμή σετ» is what a 1+1 or 2+1 costs: the app shows the price of one, with «2+1 Δώρο»;
//   - «σε επιλεγμένα καταστήματα» is always on the card;
//   - a page with days of its own («18-19/12 & 21/12») gives nothing.
//
// Pure: no database, no internet.
import crypto from 'node:crypto';
import { PER_KILO_NOTE, withUnitNote } from '../../lib/offer-unit.ts';
import { foldText } from '../../lib/product-linker.ts';
import { plainName } from './ab-leaflet-match.mjs';
import { holdsOf, SOME_SHOPS as SOME_SHOPS_NOTE } from './galaxias-leaflet.mjs';
import { daysToTimes } from './paper-leaflet.mjs';
import { onSite } from './paper-online.mjs';

/** No item code is printed: one from the words, the same as long as the leaflet prints the same ones. */
export const OWN_CODE = 'gxp-';
export const paperCode = (name) => `${OWN_CODE}${crypto.createHash('sha1').update(plainName(name)).digest('hex').slice(0, 12)}`;

const SOME_SHOPS = 'Επιλεγμένα καταστήματα';
const near = (a, b) => Math.abs(a - b) < 0.011;
const unaccented = (s) => s.normalize('NFD').replace(/\u0301/g, '').normalize('NFC');

/** The leaflets of the shop's own list (its brochures) that hold today: [{ id, title, url, from, to }]. */
export function leafletsOf(brochures, today) {
  if (!Array.isArray(brochures)) throw new Error(`no list of leaflets but ${JSON.stringify(brochures).slice(0, 200)}`);
  return brochures.map((b) => ({ id: String(b.brochure_id), title: String(b.name ?? '').trim(), url: b.pdf, from: String(b.from_date ?? '').slice(0, 10), to: String(b.to_date ?? '').slice(0, 10) }))
    .filter((l) => /^https:\/\/[^/]*galaxias\.shop\/.+\.pdf$/i.test(l.url ?? '') && l.from && l.to && l.from <= today && l.to >= today);
}

const dayNumber = (day) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;
/**
 * Its days as the cover prints them, «14/12/2026 – 31/12/2026» → { from, to }, or null. The list
 * gives the first one a day early, and the cover may print the days of a contest too: the ones
 * nearest to the list's are the leaflet's.
 */
export function coverDays(lines, listed) {
  const pad = (d, m, y) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  return lines.flatMap((l) => [...l.matchAll(/(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\s*[-–]\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/g)])
    .map(([, d1, m1, y1, d2, m2, y2]) => ({ from: pad(d1, m1, y1 ?? (Number(m1) > Number(m2) ? String(y2 - 1) : y2)), to: pad(d2, m2, y2) }))
    .map((d) => ({ d, off: Math.abs(dayNumber(d.from) - dayNumber(listed.from)) + Math.abs(dayNumber(d.to) - dayNumber(listed.to)) }))
    .filter((x) => x.off <= 2).sort((a, b) => a.off - b.off)[0]?.d ?? null;
}

const DAYS = /(?<![\d/])(\d{1,2})(?:\/(\d{1,2})(?:\/(\d{2,4}))?)?\s*(?:[-–]|έως|ως)\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?![\d/]|\s?(?:γρ|ml|lt|κιλ|λίτ|τεμ|kg|μεζ|%))|(?<![\d/])(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?![\d/]|\s?(?:γρ|ml|lt|κιλ|λίτ|τεμ|kg|μεζ|%))/giu;
/**
 * The days a page prints for itself when they are not all the leaflet's («18-19/12 & 21/12» over a
 * baguette), else null. Its prices do not hold as long as the others: nothing of it is used.
 */
export function ownDays(dated, leaflet) {
  const [first, last] = [dayNumber(leaflet.from), dayNumber(leaflet.to)];
  // Without a year: the one that brings the day nearest to the leaflet.
  const at = (d, m, y) => (y ? [Number(y) < 100 ? 2000 + Number(y) : Number(y)] : [-1, 0, 1].map((k) => Number(leaflet.to.slice(0, 4)) + k))
    .map((year) => dayNumber(`${year}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`)).sort((a, b) => Math.abs(a - last) - Math.abs(b - last))[0];
  for (const line of dated) {
    for (const [, d1, m1, y1, d2, m2, y2, d, m, y] of line.matchAll(DAYS)) {
      const [from, to] = d ? [at(d, m, y), at(d, m, y)] : [at(d1, m1 ?? m2, y1), at(d2, m2, y2)];
      if (Number.isFinite(from) && Number.isFinite(to) && (from > first || to < last)) return line;
    }
  }
  return null;
}

/** A name of the shop with its words apart: «ΟΛΟΚΛ.200ΓΡ.», «ΜΕΤΑΞΑ 5 * 70 CL». */
export const shopName = (name) => name.replace(/(\p{L})\.(?=\d)/gu, '$1. ').replace(/(?<!\d)([357]) ?\*/g, '$1 αστέρων ');

/** What one piece costs, and the sticker of a gift: a 2+1 of 2,04 € is 1,02 € «2+1 Δώρο». Null when it is not clear. */
export function priceOfOne(o) {
  if (!o.set) return { one: o.price, gift: null };
  const said = unaccented(o.printed.join(' ')).match(/(\d)\s?\+\s?(\d)\s?ΔΩΡΟ/iu);
  const all = o.proof.pieces ?? (said ? Number(said[1]) + Number(said[2]) : null);
  const [pay, free] = said ? [Number(said[1]), Number(said[2])] : [all - 1, 1];
  if (!(all >= 2 && all <= 6) || pay + free !== all) return null;
  const one = Math.round((o.price / pay) * 100) / 100;
  return o.piece && !near(o.piece, one) ? null : { one, gift: `${pay}+${free} Δώρο` };
}

/** The name as the app shows it, or { doubt }: without the leaflet's own remarks, with the one size the price is for. */
export function nameOf(o) {
  let t = o.printed.join(' ').replace(SOME_SHOPS_NOTE, ' ')
    .replace(/Οι τιμές αφορούν.*$/iu, ' ')
    .replace(/(?<!στ[ίι]κερ )-\d+(?:,\d+)?\s?[%€]\s?ΦΘΗΝΟΤΕΡΑ/giu, ' ')
    .replace(/(στ[ίι]κερ -\d+\s?%)\s?ΦΘΗΝΟΤΕΡΑ/giu, '$1')
    .replace(/\(Δεμένη προσφορά\)/giu, ' ')
    .replace(/Αγοράζοντας \d όμοιες συσκ\.|Δ[ΩΏ]ΡΟ άλλη \d συσκ\./giu, ' ')
    .replace(/δ[ώΏωΩ]ρο/giu, 'δώρο');
  if (/ [α-ω]$/u.test(o.maker ?? '')) t = t.replace(o.maker, o.maker.slice(0, -2)); // «ΕΖΑ ζ»: the sign of the brand
  if (o.set) t = t.replace(/\d\s?\+\s?\d\s?δώρο/giu, ' ');
  if (o.proof.kilo) t = t.replace(/,?\s*το κιλό/giu, ' ');
  const { size } = o.proof;
  const inside = t.match(/\((?:κ|σ)\.β\.[^)]*\)/iu)?.[0]; // «500γρ. (κ.β. 425γρ.)» says one pack twice
  if (inside) t = t.replace(inside, '(#)');
  if (size && !inside?.includes(size.words) && holdsOf(t).length > 1) {
    // «45/115/200γρ.» and «ή οικογενειακή συσκευασία 3x500γρ.»: only the size that was priced stays.
    t = t.replace(size.among, size.words);
    for (const other of holdsOf(t)) if (other.kind === size.kind && other.words !== size.words) t = t.replace(new RegExp(String.raw`\s*(?:ή|/)\s+(?:(?:οικογενειακή|οικ\.)\s+(?:συσκευασία|συσκ\.)\s+)?${other.words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'iu'), '');
    if (holdsOf(t).some((h) => h.kind === size.kind && Math.abs(h.amount - size.amount) > 1e-6)) return { doubt: 'several sizes and one price' };
  }
  t = t.replace(/\s+([,.)])/g, '$1').replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').trim();
  if (inside) t = t.replace('(#)', inside);
  if (o.range && /\s(?:ή|&|και)\s|,\s?\p{L}|\//iu.test(t.replace(/\([^)]*\)/g, ' '))) return { doubt: 'the price is for one of several kinds' };
  if (o.range && !size) return { doubt: 'the price is for a whole range' };
  if (/προϊόντα|(?<!\p{L})(?:όλα|όλες|όλοι)(?!\p{L}) τ/iu.test(t)) return { doubt: 'the price is for a whole range' };
  if ((t.match(/\p{L}{3,}/gu) ?? []).length < (o.proof.fits ? 1 : 2)) return { doubt: 'hardly a name' };
  return { name: t };
}

/** An old price only when the two prices per kilo beside it say the same, or none is printed. */
export function oldPriceOf(o) {
  if (!o.oldPrice || o.oldPrice <= o.price) return null;
  const u = o.unitPrice;
  return !u?.before || Math.abs(u.value / u.before - o.price / o.oldPrice) < 0.012 + 0.006 / u.value ? o.oldPrice : null;
}

const SURE = ['online', 'unclear', 'absent'];
const NET = /\s*(\S+)\s*\((?:κ|σ)\.β\.\s*([^)]*)\)/iu;
// «500γρ. (κ.β. 425γρ.)»: the shop may write either weight. Its sizes read «1lt», «1kg».
const asWritten = (name) => (NET.test(name) ? [name.replace(NET, ' $1'), name.replace(NET, ' $2')] : [name]).map((n) => [n.replace(/(\d) λίτρ[οα]/gu, '$1lt').replace(/(\d) κιλ[όά]/gu, '$1kg')]);

const ENOUGH = 10; const STILL_TRUE = 0.85;
/**
 * offers: of lib/galaxias-leaflet, of one leaflet ({ id, from, to }). shop: indexShop(the shop's
 * items, each with `now`: what it asks today).
 * → { items, left, onWeb, same, compared, overtaken }: today's offers for ingestOffers, what was
 * left out and why, how many the shop has itself, and for how many of those it asks the same.
 */
export function toItems(offers, leaflet, { shop }) {
  const items = new Map(); const left = []; const twoPrices = new Set();
  let onWeb = 0; let same = 0; let compared = 0;
  const { validFrom, validUntil } = daysToTimes(leaflet.from, leaflet.to);
  for (const o of offers) {
    const leave = (why) => left.push({ leaflet: leaflet.id, page: o.page, name: o.printed.join(' '), price: o.price, why });
    if (ownDays(o.dated ?? [], leaflet)) { leave('its page has days of its own'); continue; }
    if (o.proof.fits === false) { leave('price ÷ size is not the printed price per kilo'); continue; }
    const cost = priceOfOne(o);
    if (!cost) { leave('what one of the set costs is not clear'); continue; }
    const { name, doubt } = nameOf(o);
    if (doubt) { leave(doubt); continue; }
    const kilo = Boolean(o.proof.kilo);
    const old = o.set ? null : oldPriceOf(o);
    // On a producer's own page nothing sets the maker apart: it is the first word.
    const maker = o.maker ?? name.match(/\p{L}[\p{L}’'&]+/u)?.[0] ?? null;
    const there = asWritten(name).map((lines) => onSite({ lines, maker, per: kilo ? 'kilo' : 'one', price: cost.one, one: cost.one, oldPrice: old }, shop))
      .sort((a, b) => SURE.indexOf(a.state) - SURE.indexOf(b.state))[0];
    if (there.state === 'online') {
      onWeb++;
      if (there.item?.now != null && !kilo) { compared++; if (near(there.item.now, cost.one)) same++; }
      continue;
    }
    if (there.state !== 'absent') { leave(`the shop may have it: ${there.near[0]?.name ?? there.why}`); continue; }
    const code = paperCode(name);
    const twin = items.get(code);
    if (twin && twin.price !== cost.one) twoPrices.add(code);
    if (twin) continue; // printed on two pages
    const onSticker = o.someShops && !cost.gift && !old && !kilo;
    const sticker = cost.gift ?? (onSticker ? SOME_SHOPS : null);
    items.set(code, {
      name: o.someShops && !onSticker ? `${name} (σε επιλεγμένα καταστήματα)` : name,
      price: cost.one,
      originalPrice: old,
      chainItemcode: code,
      category: null,
      validFrom: validFrom.toISOString(),
      validUntil: validUntil.toISOString(),
      description: kilo ? withUnitNote(sticker, PER_KILO_NOTE) : sticker,
      offerType: old ? 'strikethrough' : 'mono',
      printed: { leaflet: leaflet.id, page: o.page, name, kilo, offer: o },
    });
  }
  for (const code of twoPrices) {
    const { price, printed } = items.get(code);
    items.delete(code);
    left.push({ leaflet: leaflet.id, page: printed.page, name: printed.name, price, why: 'printed twice with two prices' });
  }
  const overtaken = compared < ENOUGH ? `only ${compared} of its items can be compared with the shop`
    : same < compared * STILL_TRUE ? `the shop asks its price for only ${same} of ${compared} items` : null;
  return { items: [...items.values()], left, onWeb, same, compared, overtaken };
}

const BAKED = /μελομακαρον|κουραμπιε|μπισκοτ|κουλουρ|τσουρεκ|βασιλοπιτ|παξιμαδ|ψωμι|κεικ|γλυκισμα|μπακλαβ/;
/** What lib/dm-shelves asks about a printed item to find its shelf in the app. */
export const toShelve = ({ name, page, maker, kilo }) => {
  const baked = kilo && BAKED.test(foldText(name));
  return { name, also: null, page, brand: maker, loose: kilo && !baked, baked, noAmount: !kilo && !holdsOf(name).length };
};
