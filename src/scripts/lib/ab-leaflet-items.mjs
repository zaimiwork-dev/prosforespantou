// From what ΑΒ's leaflet prints to the offers the app shows (2026-12-23).
//
// lib/ab-leaflet reads the page, lib/ab-leaflet-match finds the same item on
// ab.gr, this file decides what a shopper sees. What the leaflet does not say
// for certain is left out with its reason, never filled in:
//   - a pack ab.gr also sells carries ab.gr's code, name and photo, so it stands
//     beside the other stores' prices;
//   - food by the kilo and packs that are not on ab.gr keep the leaflet's own
//     words, with a code made of them;
//   - the price is the price of ONE piece, with «1+1 Δώρο» or «-20% στα 2» as
//     the sticker (the way ΑΒ's offers from its site are stored);
//   - an old price only when it and the printed percentage agree;
//   - an offer the app already has from ab.gr, at this price or lower, is not
//     shown a second time.
//
// Pure: no database, no internet.
import crypto from 'node:crypto';
import { categorizeForChain } from '../../lib/categories.ts';
import { PER_KILO_NOTE, withUnitNote } from '../../lib/offer-unit.ts';
import { foldText } from '../../lib/product-linker.ts';
import { percentFits, priceFitsSize } from './ab-leaflet.mjs';
import { findItem, plainName } from './ab-leaflet-match.mjs';
import { parseHeaderDates } from './athens-dates.mjs';
import { decideDepartments } from './similar-department.mjs';

const near = (a, b) => Math.abs(a - b) < 0.011;
const toCents = (v) => Math.round(v * 100) / 100;

/**
 * What one piece costs. «οι 2 συσκ. 4,40€» beside «2,75€» and -20% is 2,75 for
 * one; «1+1 ΔΩΡΟ» charges one of the two. Null when the numbers do not add up.
 */
export function priceOfOne(o) {
  if (o.per === 'one' || o.per === 'kilo') return o.price;
  const packs = Number(o.per?.match(/^x(\d+)$/)?.[1]);
  if (!packs) return null;
  if (o.gift) {
    const one = toCents(o.price / o.gift.pay);
    return o.gift.pay + o.gift.free === packs && (!o.single || near(o.single, one)) ? one : null;
  }
  if (!o.percent || !o.single) return null;
  const paid = 1 - o.percent / 100;
  if (near(o.single * packs * paid, o.price)) return o.single;
  // The price beside it can be that of all the packs («7,98€» for the two).
  return near(o.single * paid, o.price) ? toCents(o.single / packs) : null;
}

// What the counters sell, for words ab.gr itself writes only in capitals or never.
const COUNTER = `κότα κόκορας κόκορα κοτόπουλο γαλοπούλα πάπια πάπιας χήνα κουνέλι χοιρίδιο γουρουνόπουλο γουρουνοπούλα χοιρινό
  χοιρινή χοιρινά μοσχάρι μοσχαρίσιο μοσχαρίσια μοσχαράκι μόσχου βόειο βόεια βόειος αρνί αρνάκι αρνίσιο κατσίκι κατσικάκι ερίφιο
  πρόβειο κιμάς κότσι σπάλα μπούτι πανσέτα πανσέτας μπριζόλα μπριζόλες μπριζολάκια παϊδάκια λαιμός στήθος φτερούγες συκώτι
  συκωταριά κοντοσούβλι κοκορέτσι εξοχικό ρολό φιλέτο φιλέτα σουβλάκι σουβλάκια σουτζουκάκια μπιφτέκι μπιφτέκια λουκάνικο
  λουκάνικα σνίτσελ γύρος οσομπούκο ψαρονέφρι φέτα γραβιέρα κεφαλογραβιέρα κεφαλοτύρι κασέρι μανούρι ανθότυρο ανθότυρος
  μυζήθρα μιτατοτύρι λαδοτύρι μετσοβόνε κοπανιστή τελεμές φορμαέλα σφέλα γαλοτύρι σολομός τσιπούρα λαβράκι γαρίδες
  καλαμάρι καλαμάρια χταπόδι σουπιές μπακαλιάρος φαγκρί γαύρος σαρδέλα ξιφίας πέστροφα μύδια γη`.split(/\s+/);

/**
 * The usual spelling of words the leaflet prints in capitals: «ΧΟΙΡΙΝΗ ΣΠΑΛΑ» →
 * «Χοιρινή Σπάλα», as ab.gr writes them. Makers (ab.gr keeps those in capitals)
 * and unknown words stay as printed; a name in Latin letters changes as a whole
 * or not at all («HOT WHEELS»).
 */
export function speller(names) {
  const known = new Map();
  const learn = (word, times) => {
    const key = foldText(word);
    if (!known.has(key)) known.set(key, { capitals: 0, small: new Map() });
    const ways = known.get(key);
    if (word === word.toLocaleUpperCase('el')) ways.capitals += times;
    else ways.small.set(word, (ways.small.get(word) ?? 0) + times);
  };
  for (const word of names.flatMap((n) => n.match(/\p{L}{2,}/gu) ?? [])) learn(word, 1);
  for (const word of COUNTER) learn(word, 1e6);
  const usual = (word) => {
    const ways = known.get(foldText(word));
    const [best, times] = [...(ways?.small ?? [])].sort((a, b) => b[1] - a[1])[0] ?? [];
    return times > 1 && times > ways.capitals ? best[0].toLocaleUpperCase('el') + best.slice(1) : null;
  };
  return (text) => text
    .replace(/(?<!\p{L})[Α-Ω]{2,}(?!\p{L})/gu, (word) => usual(word) ?? word)
    .replace(/(?<!\p{L})[A-Z]{2,}(?:\s+[A-Z]{2,})*(?!\p{L})/gu, (all) => {
      const words = all.split(/\s+/).map(usual);
      return words.every(Boolean) ? words.join(' ') : all;
    });
}

/** No item code is printed: one from the words, the same as long as ΑΒ prints the same ones. */
export const OWN_CODE = 'abl-';
export const leafletCode = (name) => `${OWN_CODE}${crypto.createHash('sha1').update(plainName(name)).digest('hex').slice(0, 12)}`;

// Food by the kilo comes from a counter, never from the pet food or the freezer.
const COUNTERS = new Set(['Κρέας & Ψάρι', 'Τυριά & Αλλαντικά', 'Φρούτα & Λαχανικά']);
const keywords = (name) => categorizeForChain('ab', name).dept;
// No department of ours; ab.gr's neighbours would put them with the household things.
const TOY = /monopoly|barbie|hot wheels|\blego\b|playmobil|παιχνιδ|κουκλα|επιτραπεζιο (?!νερο|αλατι)/;
const isToy = (name) => TOY.test(foldText(name)) && keywords(name) === 'Άλλο';
const MAX_STICKER = 24; // lib/sticker
const MAX_CONDITION = 60;

/**
 * offers: of lib/ab-leaflet, each with `leaflet` (which file). `dates`: the dates
 * on each file's cover. index: ab.gr's items (indexItems), each with its `aisle`
 * (as ab.gr says it), our `department`, `webPrice` when ab.gr itself has it on
 * offer today and `leafletPrice` when this leaflet already gave it one.
 * `spell`: speller(ab.gr's names). `similar`: similarDepartments(ab.gr's items).
 *
 * → { items, left, later, onWeb }: the offers of today for ingestOffers, what was
 * left out and why, how many printed offers have not started or are over, and how
 * many ab.gr itself shows.
 */
export function toItems(offers, { index, spell, similar, now, dates: cover }) {
  const items = new Map();
  const left = [];
  let later = 0;
  let onWeb = 0;
  const twoPrices = new Set();
  for (const o of offers) {
    if (o.kind === 'plain' || o.kind === 'everyday') continue;
    const printed = o.lines.join(' ').replace(/\s+/g, ' ').trim();
    const leave = (why) => left.push({ leaflet: o.leaflet, page: o.page, name: printed, price: o.price, why });
    if (o.kind !== 'offer') { leave('the price stands on a box of an unknown colour'); continue; }
    const whole = parseHeaderDates(cover?.[o.leaflet], now);
    const dates = o.dates ? parseHeaderDates(o.dates, now) : whole;
    if (!dates) { leave('it is not clear on which days it holds'); continue; }
    if (whole && (dates.validFrom < whole.validFrom || dates.validUntil > whole.validUntil)) {
      leave(`its days ${o.dates} are not among the leaflet's ${cover[o.leaflet]}`);
      continue;
    }
    if (new Date(dates.validFrom) > now || new Date(dates.validUntil) < now) { later++; continue; }
    const price = priceOfOne(o);
    if (price == null) { leave(`what «${o.label ?? '?'}» and «${o.tag ?? ''}» cost for one piece is not clear`); continue; }

    const asked = { ...o, one: price };
    // An item this leaflet offer was already tied to stays: ab.gr may change
    // its price tomorrow, the paper does not.
    const kept = index.filter((e) => e.item.leafletPrice === price);
    const item = findItem(asked, kept).item ?? findItem(asked, index).item;
    if (!item && priceFitsSize(o) === false) { leave(`price ÷ size is not the printed ${o.unitPrice.value} per ${o.unitPrice.per}`); continue; }
    const loose = o.per === 'kilo';
    // By the kilo the site's own offer also says what the pack weighs.
    if (item?.webPrice && (loose || item.webPrice < price + 0.011)) { onWeb++; continue; }

    const old = percentFits(o) === true ? o.oldPrice : null;
    let sticker = o.gift ? `${o.gift.pay}+${o.gift.free} Δώρο` : /^x/.test(o.per) ? `-${o.percent}% στα ${o.per.slice(1)}` : null;
    let name = item && !loose ? item.name : spell(printed);
    // «Σε επιλεγμένα καταστήματα»: a condition is always on the card, or there is no card.
    const condition = o.conditions.join(' · ').replace(/\s+/g, ' ').trim();
    if (condition.length > MAX_CONDITION) { leave(`a condition too long for a card: «${condition}»`); continue; }
    const short = condition.replace(/^Σε (\p{Ll})/u, (_, c) => c.toLocaleUpperCase('el'));
    if (condition && !sticker && !old && !loose && short.length <= MAX_STICKER) sticker = short;
    else if (condition) name += ` (${condition[0].toLocaleLowerCase('el')}${condition.slice(1)})`;

    const code = item && !loose ? item.code : leafletCode(printed);
    const same = items.get(code);
    if (same && same.price !== price) twoPrices.add(code);
    if (same && same.validUntil >= dates.validUntil) continue; // printed on two pages
    items.set(code, {
      name,
      price,
      originalPrice: old,
      chainItemcode: code,
      category: item?.aisle ?? null,
      validFrom: dates.validFrom,
      validUntil: dates.validUntil,
      description: loose ? withUnitNote(sticker, PER_KILO_NOTE) : sticker,
      offerType: old ? 'strikethrough' : 'mono',
      onSite: item && !loose ? item.code : null,
      printed: { leaflet: o.leaflet, page: o.page, name: printed, department: item?.department ?? null, loose, card: o.card, nameBox: o.nameBox, priceBox: o.priceBox },
    });
  }
  for (const code of twoPrices) {
    const { name, price, printed } = items.get(code);
    items.delete(code);
    left.push({ leaflet: printed.leaflet, page: printed.page, name, price, why: 'printed twice with two prices' });
  }
  const list = [...items.values()];
  const departments = decideDepartments(
    list.map(({ printed: p }) => ({ name: p.name, page: `${p.leaflet} ${p.page}`, known: p.department, only: p.loose ? COUNTERS : null })),
    similar, keywords,
  );
  // ΑΒ's own aisle when the item is on its site, else our department's name.
  list.forEach((item, i) => { item.category ??= isToy(item.printed.name) ? 'Παιχνίδια' : departments[i]; });
  return { items: list, left, later, onWeb };
}
