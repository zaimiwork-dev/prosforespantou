// What an offer's price is FOR: one kilo, one piece, or the pack its name states.
//
// Stores sell loose food by weight, and the shopper must see it: «Μανταρίνια
// 1,30 €» says nothing without «το κιλό» (testers, 2026-12-22). An importer
// writes the store's own statement in the offer's description («Το κιλό», as
// Lidl does itself), only when the store states it: never guessed from a name.
//
// The statement wins over a size in the name. Μασούτης sells «Πατάτες
// Νευροκοπίου 3kg» at 1,05 € PER KILO; divided by the 3 kg of the name the card
// said 0,35 €/κιλό.
//
// Pure and strip-safe: importers (.mjs), API, website and lists share it.
import { DRAINED_RE, foldSizes, netQuantity, packAtEnd, PIECE_WORD, piecePrice, prettySize, splitNameAndSize, UNCLEAR_PACK_NOTE, unitPrice, type PiecePrice, type UnitPrice } from './pack-info.ts';
import { isSizeText, NOTE_SEPARATOR, priceCondition, splitNote } from './sticker.ts';

export const PER_KILO_NOTE = 'Το κιλό';
export const PER_PIECE_NOTE = 'Το τεμάχιο';

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

/** «SUPER ΤΙΜΗ» + «Το κιλό» → «SUPER ΤΙΜΗ · Το κιλό», for an offer that has both. */
export const withUnitNote = (sticker: string | null | undefined, unit: string): string =>
  sticker?.trim() ? `${sticker.trim()}${NOTE_SEPARATOR}${unit}` : unit;

/** The store says the price is for one kilo. */
export const isPerKilo = (description: string | null | undefined): boolean =>
  /^(?:το|ανα)\s+κιλο$/.test(fold(splitNote(description).unit ?? ''));

/** The name and the store's own numbers contradict each other: no price per kilo or piece. */
export const isUnclearPack = (description: string | null | undefined): boolean =>
  fold(splitNote(description).unit ?? '') === fold(UNCLEAR_PACK_NOTE);

/**
 * The size or selling unit the store wrote in the description («650 g», «Το
 * κιλό»), else null. «Κάθε συσκευασία» on a pair of trousers says nothing.
 */
export function sizeTextOf(description: string | null | undefined): string | null {
  const t = splitNote(description).unit ?? '';
  return t.length <= 24 && isSizeText(t) && !/^καθε\s+\D+$/.test(fold(t)) ? t : null;
}

const SIZE_OR_COUNT = String.raw`(?:\d{3,4}\+)?(?:\d{1,3}\s*${PIECE_WORD}?\s*[x×χ*]\s*)?\d+(?:[.,]\d+)?\s*(?:ml|lt|l|gr|g|γρ|kg|κιλ[α-ω]*|τεμ[α-ω]*|τμχ)\.?(?![a-zα-ω])`;
const SIZES_IN_NAME = new RegExp(SIZE_OR_COUNT, 'g');
// A space belongs to the size after it, never to two places at once: read both ways,
// a name with 22 sizes took 0,7 seconds and every further one doubled it (2026-12-25).
const SIZES_AT_END = new RegExp(String.raw`(?:[\s,(]*(?:\d{1,2}\/)?${SIZE_OR_COUNT}(?:\s*\))?)+\s*$`, 'i');

// «Αισμπεργκ Εγχωρια Κιλ», «ΜΠΕΪΚΟΝ ΦΕΤΕΣ ΚΙΛΟΥ» (Γαλαξίας) too; not «3 κιλά».
const KILO_IN_NAME = /\s*[(,\-–]?\s*(?:[τt]ιμ[ήη]\s+κιλο[ύυ]|(?<!με\s+)(?:το|αν[άα])\s+κιλ[όο]|(?<=[\s(])(?<!(?:\d|[.,]|το|αν[άα]|μισ[όοούύ]+)\s*)κιλ(?:[όοάα]|[οό][υύ])?\.?)\s*\)?\s*$/i;

/** «Τομάτες Τιμή Κιλού» → «Τομάτες»; null when the name does not say «by the kilo». */
export const nameByKilo = (name: string): string | null => (KILO_IN_NAME.test(name) ? name.replace(KILO_IN_NAME, '') || name : null);

// «ΠΙΝΔΟΣ Φτερούγες … Έκπτωση 20%» beside a «−10%» badge (7 chickens at ΑΒ,
// tester 2026-12-22): the first is printed on the pack by the producer, the
// second is what the store takes off. With a badge of its own the card leaves
// the pack's words out; without one they stay, they are the store's only claim.
const PACK_DISCOUNT = /\s*\(?\s*[-–]?\s*(?:[έε]κπτωση\s+\d{1,2}\s?%|\d{1,2}\s?%\s*(?:[έε]κπτωση|φθην[όο]τερ[αηο]))\s*\)?/giu;
export const withoutPackDiscount = (title: string, percent: number | null | undefined): string =>
  percent && percent > 0 ? title.replace(PACK_DISCOUNT, '').trim() || title : title;

/**
 * The two lines of a card: the name, and the size or unit under it. By the kilo
 * a size stays in the name («Πατάτες 3kg») and a closing «Τιμή Κιλού» or «(το
 * κιλό)» leaves it: the line below says «Το κιλό». A price not everyone pays says so
 * first: «Με Lidl Plus · 1 Kg», «Μόνο online · 88τεμ».
 */
export function cardLines(name: string, description?: string | null): { title: string; size: string | null } {
  const condition = priceCondition(description);
  const lines = nameAndSize(name, description);
  return condition ? { title: lines.title, size: lines.size ? `${condition}${NOTE_SEPARATOR}${lines.size}` : condition } : lines;
}

function nameAndSize(name: string, description?: string | null): { title: string; size: string | null } {
  if (isPerKilo(description) || KILO_IN_NAME.test(name)) return { title: nameByKilo(name) ?? name, size: PER_KILO_NOTE };
  const parts = packAtEnd(name);
  if (isUnclearPack(description)) return { title: parts.title, size: prettySize(parts.size) ?? UNCLEAR_PACK_NOTE };
  const stated = sizeTextOf(description);
  // A count («20 τεμ.») does not replace the size in the name («σακούλες 30 L»).
  if (!stated || (parts.size && !netQuantity(stated))) return { title: parts.title, size: prettySize(parts.size) };
  // «Σακούλες … 60L 20τεμ.» + «20τεμ.»: only what the size line says leaves the name.
  if (name.endsWith(` ${stated}`)) return { title: name.slice(0, -stated.length).trim(), size: prettySize(stated) };
  // «Φαρίνα Κόκκινη 500gr 3τεμ» + «3x500gr»: said once, on the size line.
  const bare = name.replace(SIZES_AT_END, '').trim();
  return { title: bare.split(/\s+/).length >= 2 ? bare : name, size: prettySize(stated) };
}

/**
 * The size of a product record, for an offer that states none. Where the field beside
 * the name contradicts the name, the name is right: «1 l» is Μασούτης' blank, and a
 * hair dye of 40 ml stood at 4,31 €/λίτρο (2026-12-25: a thousand records, 17 offers).
 */
export function recordSize(record: { name?: string | null; unitInfo?: string | null } | null | undefined): string | null {
  const [own, field] = [netQuantity(record?.name), netQuantity(record?.unitInfo)];
  return !own || !field || bothTrue(own, field) ? record?.unitInfo ?? null : splitNameAndSize(record?.name ?? '').size;
}
type Net = NonNullable<ReturnType<typeof netQuantity>>;
// Ketchup of 430 ml weighs 460 g and an ice cream of 440 ml 293 g: both are printed on
// it. The same number twice («Vodka 1lt», «1 kg») is a slip of the unit.
function bothTrue(own: Net, field: Net): boolean {
  if (own.per === field.per) return Math.abs(own.qty / field.qty - 1) <= 0.03;
  const perMl = own.per === 'κιλό' ? own.qty / field.qty : field.qty / own.qty;
  return field.qty !== 1000 && perMl > 0.4 && perMl < 1.6 && Math.abs(perMl - 1) > 0.01;
}

export type PricedText = {
  name: string;
  price: number | null | undefined;
  description?: string | null;
  unitInfo?: string | null;
};

/**
 * «1+1 Δώρο», «2+1 Δώρο» as the store's sticker: for the price of `pay` pieces
 * you take `take`. The price printed on such an offer is the price of ONE piece
 * (My Market: «6,58€ Αρχ. τιμή σετ (3,29€ X 2)», «3,29€ Τελ. τιμή σετ»). Null
 * when the name counts the gift itself («330ml (9+3 Δώρο)»): there the price is
 * the price of the pack.
 */
export function giftOffer(name: string, description: string | null | undefined): { pay: number; take: number } | null {
  const m = fold(splitNote(description).sticker ?? '').match(/^(\d{1,2})\s*\+\s*(\d{1,2})(?:\s*δωρο)?$/);
  if (!m || /\d\s*\+\s*\d|\+\s*\d+\s*(?:τεμ\.?\s*)?δωρ/.test(fold(name))) return null;
  const pay = parseInt(m[1], 10);
  const free = parseInt(m[2], 10);
  return pay >= 1 && free >= 1 && pay + free <= 12 ? { pay, take: pay + free } : null;
}

/** «2+1 Δώρο» at 0,78 €: 0,52 € each if you take all three. Null without a gift. */
export function eachWithGift(name: string, description: string | null | undefined, price: number | null | undefined): { pay: number; take: number; each: number } | null {
  const gift = giftOffer(name, description);
  return gift && price && price > 0 ? { ...gift, each: Math.round((price * gift.pay * 100) / gift.take) / 100 } : null;
}

// The text a price is worked out from. A size the store states itself wins over
// the one in the name, which leaves the text («Μπάρες 4τεμ 35gr» + «4x35gr»).
const withStated = (name: string, sizeText: string): string =>
  `${statesSize(name) ? foldSizes(name).replace(SIZES_IN_NAME, ' ') : name} ${sizeText}`;

/** The name with the size the store wrote beside it (Lidl never writes one in the name). */
export const sizedName = (name: string, description: string | null | undefined): string => {
  const sizeText = sizeTextOf(description);
  return sizeText ? withStated(name, sizeText) : name;
};

/** What one piece of the offer really costs, a gift counted in. */
const paidEach = ({ name, price, description }: PricedText): number | null | undefined => {
  const gift = giftOffer(name, description);
  return gift && price ? (price * gift.pay) / gift.take : price;
};

/** €/κιλό, €/λίτρο, €/τεμ. … of an offer: the store's statement, then its name, then the product record. */
export function offerUnitPrice(o: PricedText): UnitPrice | null {
  const { name, description, unitInfo: record } = o;
  if (isUnclearPack(description)) return null;
  const price = paidEach(o);
  // «Το κιλό» or a tray of «~1,2kg» on the product record is one store's way of
  // selling it; this offer may be another pack at another store.
  const unitInfo = isPerKilo(record) || record?.includes('~') ? null : record;
  if (isPerKilo(description) || nameByKilo(name) !== null) return price && price > 0 ? { per: 'κιλό', value: Math.round(price * 100) / 100 } : null;
  const sizeText = sizeTextOf(description);
  return (sizeText ? unitPrice(withStated(name, sizeText), price) : null)
    || unitPrice(name, price)
    || (unitInfo ? unitPrice(`${name} ${unitInfo}`, price) : null);
}

/** €/κιλό by the weight the store states, whatever the pack is counted in: rolls of 94 g and of 1 kg. */
export function pricePerWeight(o: PricedText): UnitPrice | null {
  const price = paidEach(o);
  const size = netQuantity(sizedName(o.name, o.description));
  return price && size?.per === 'κιλό' ? { per: 'κιλό', value: Math.round((price / size.qty) * 100000) / 100 } : null;
}

/** One piece of a pack or of a «1+1», from the same text its unit price came from. A price per kilo buys no pack. */
export function offerPiecePrice(o: PricedText, unit: UnitPrice | null): PiecePrice | null {
  if (isPerKilo(o.description) || isUnclearPack(o.description)) return null;
  const price = paidEach(o);
  const sizeText = sizeTextOf(o.description);
  const piece = (sizeText ? piecePrice(withStated(o.name, sizeText), price, unit) : null)
    || piecePrice(o.name, price, unit)
    || (o.unitInfo ? piecePrice(`${o.name} ${o.unitInfo}`, price, unit) : null);
  const gift = giftOffer(o.name, o.description);
  // «1+1» on a pack of 6 bars: twelve bars for that price, not six (tester, 2026-12-31).
  if (piece) return gift ? { ...piece, units: piece.units * gift.take } : piece;
  return gift && price && (unit?.per === 'κιλό' || unit?.per === 'λίτρο') ? { units: gift.take, value: Math.round(price * 100) / 100 } : null;
}

const ONE_SIZE = new RegExp(String.raw`(\d{1,3}\s*${PIECE_WORD}?\s*[x×χ*]\s*)?((\d+(?:[.,]\d+)?)\s*(ml|lt|l|gr|g|γρ|kg))(?![a-zα-ω])`);

const COUNT_IN_NAME = /(\d{1,3})\s*(?:τεμ|τμχ|pack|πακ|φακ|καψ|caps|[x×χ*]\s*\d)/g;
const SUM_COUNT = /(\d{1,2})\s*\+\s*(\d{1,2})(?!\s*(?:\d|ml|gr|g|γρ))/;

// Does the name count so many pieces? «Μύλος 3 Πιπέρια» counts peppers.
function nameCounts(n: string, pieces: number): boolean {
  if ([...n.matchAll(COUNT_IN_NAME)].some((m) => parseInt(m[1], 10) === pieces)) return true;
  const sum = n.match(SUM_COUNT);
  if (sum && parseInt(sum[1], 10) + parseInt(sum[2], 10) === pieces) return true;
  return pieces === 6 && /six|6αδα/.test(n); // foldSizes writes «εξάδα» as «6αδα»
}

/**
 * What is in the pack, when the name leaves it open and the price per kilo or
 * litre the STORE prints settles it: «Μπάρες 4τεμ 35gr» at 3,52 € and 25,14
 * €/κιλό is «4x35gr», the water «Ecosix 1.5lt» at 0,19 €/λίτρο is «6x1.5lt».
 *
 * The store's number proves nothing alone: My Market prints 24,32 €/λίτρο on a
 * cream of 50 ml at 12,16 € (a decimal slip) and 39,78 €/κιλό on «Σαπούνι 4x90gr»
 * at 3,58 €, but it is right on «Τορτίγιες 6x375gr» at 1,75 € (one pack of 375 g).
 * So the name must count the same pieces, and where the two contradict each other
 * the answer is UNCLEAR_PACK_NOTE: no price per kilo (first import, 2026-12-22).
 *
 * Null when both agree, when the store counts the drained weight (cans), and
 * when the item is compared by the wash, the roll or the piece anyway.
 * `price` is what one piece costs, a gift counted in.
 */
export function packFromStorePrice(name: string, price: number, printed: { per: string; value: number } | null | undefined): string | null {
  const own = netQuantity(name);
  if (!own || !printed || own.per !== printed.per || !(price > 0) || !(printed.value > 0)) return null;
  const real = (price / printed.value) * 1000;
  // Both prices are rounded to a cent; a small one says little.
  const slack = 0.015 + 0.005 / printed.value + 0.005 / price;
  const fits = (qty: number) => Math.abs(real / qty - 1) <= slack;
  if (slack > 0.08 || fits(own.qty)) return null;
  const n = foldSizes(name);
  if (real < own.qty && DRAINED_RE.test(n)) return null;
  const ours = unitPrice(name, price)?.per;
  const unclear = ours === 'κιλό' || ours === 'λίτρο' ? UNCLEAR_PACK_NOTE : null;

  const size = n.match(ONE_SIZE);
  const one = size && netQuantity(size[2]);
  if (!size || !one) return null;
  const text = size[2].replace(/\s+/g, '');
  // «4x90gr» is 360 g and «330ml 6τεμ» six cans, whatever the store counts.
  if (fits(one.qty)) return unclear;
  const pieces = Math.round(real / one.qty);
  if (pieces >= 2 && pieces <= 24 && slack * pieces < 0.5 && fits(pieces * one.qty)) return nameCounts(n, pieces) ? `${pieces}x${text}` : unclear;
  // No reading fits. Down to 55 % it is a drained weight (tomatoes 240 of 400 g)
  // or an old size; more than the name says, or half of it, is a mistake on one
  // of the two sides («400gr» of fish priced as 200 g).
  return real > own.qty * 1.25 || real < own.qty * 0.55 ? unclear : null;
}

/** Does the name itself say how much is in the pack? */
export const statesSize = (name: string): boolean => netQuantity(name) !== null;
