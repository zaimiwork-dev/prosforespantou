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
import { DRAINED_RE, foldSizes, netQuantity, parsePack, piecePrice, prettySize, splitNameAndSize, unitPrice, type PiecePrice, type UnitPrice } from './pack-info.ts';
import { isSizeText, NOTE_SEPARATOR, splitNote } from './sticker.ts';

export const PER_KILO_NOTE = 'Το κιλό';
export const PER_PIECE_NOTE = 'Το τεμάχιο';

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

/** «SUPER ΤΙΜΗ» + «Το κιλό» → «SUPER ΤΙΜΗ · Το κιλό», for an offer that has both. */
export const withUnitNote = (sticker: string | null | undefined, unit: string): string =>
  sticker?.trim() ? `${sticker.trim()}${NOTE_SEPARATOR}${unit}` : unit;

/** The store says the price is for one kilo. */
export const isPerKilo = (description: string | null | undefined): boolean =>
  /^(?:το|ανα)\s+κιλο$/.test(fold(splitNote(description).unit ?? ''));

/**
 * The size or selling unit the store wrote in the description («650 g», «Το
 * κιλό»), else null. «Κάθε συσκευασία» on a pair of trousers says nothing.
 */
export function sizeTextOf(description: string | null | undefined): string | null {
  const t = splitNote(description).unit ?? '';
  return t.length <= 24 && isSizeText(t) && !/^καθε\s+\D+$/.test(fold(t)) ? t : null;
}

const SIZE_OR_COUNT = String.raw`(?:\d{1,3}\s*(?:τεμ[α-ω]*\.?|τμχ\.?)?\s*[x×χ*]\s*)?\d+(?:[.,]\d+)?\s*(?:ml|lt|l|gr|g|γρ|kg|κιλ[α-ω]*|τεμ[α-ω]*|τμχ)\.?(?![a-zα-ω])`;
const SIZES_IN_NAME = new RegExp(SIZE_OR_COUNT, 'g');
const SIZES_AT_END = new RegExp(String.raw`(?:[\s,(]*${SIZE_OR_COUNT}\s*\)?)+\s*$`, 'i');

const KILO_IN_NAME = /\s*[(,\-–]?\s*(?:τιμ[ήη]\s+κιλο[ύυ]|(?<!με\s+)(?:το|αν[άα])\s+κιλ[όο])\s*\)?\s*$/i;

/** «Τομάτες Τιμή Κιλού» → «Τομάτες»; null when the name does not say «by the kilo». */
export const nameByKilo = (name: string): string | null => (KILO_IN_NAME.test(name) ? name.replace(KILO_IN_NAME, '') || name : null);

/**
 * The two lines of a card: the name, and the size or unit under it. By the kilo
 * a size stays in the name («Πατάτες 3kg») and a closing «Τιμή Κιλού» or «(το
 * κιλό)» leaves it: the line below says «Το κιλό».
 */
export function cardLines(name: string, description?: string | null): { title: string; size: string | null } {
  if (isPerKilo(description) || KILO_IN_NAME.test(name)) return { title: nameByKilo(name) ?? name, size: PER_KILO_NOTE };
  const parts = splitNameAndSize(name);
  const stated = sizeTextOf(description);
  // A count («20 τεμ.») does not replace the size in the name («σακούλες 30 L»).
  if (!stated || (parts.size && !netQuantity(stated))) return { title: parts.title, size: prettySize(parts.size) };
  // «Φαρίνα Κόκκινη 500gr 3τεμ» + «3x500gr»: said once, on the size line.
  const bare = name.replace(SIZES_AT_END, '').trim();
  return { title: bare.split(/\s+/).length >= 2 ? bare : name, size: prettySize(stated) };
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

// The text a price is worked out from. A size the store states itself wins over
// the one in the name, which leaves the text («Μπάρες 4τεμ 35gr» + «4x35gr»).
const withStated = (name: string, sizeText: string): string =>
  `${statesSize(name) ? foldSizes(name).replace(SIZES_IN_NAME, ' ') : name} ${sizeText}`;

/** What one piece of the offer really costs, a gift counted in. */
const paidEach = ({ name, price, description }: PricedText): number | null | undefined => {
  const gift = giftOffer(name, description);
  return gift && price ? (price * gift.pay) / gift.take : price;
};

/** €/κιλό, €/λίτρο, €/τεμ. … of an offer: the store's statement, then its name, then the product record. */
export function offerUnitPrice(o: PricedText): UnitPrice | null {
  const { name, description, unitInfo: record } = o;
  const price = paidEach(o);
  // «Το κιλό» on the product record is one store's way of selling it; this
  // offer may be a pack of it at another store.
  const unitInfo = isPerKilo(record) ? null : record;
  if (isPerKilo(description)) return price && price > 0 ? { per: 'κιλό', value: Math.round(price * 100) / 100 } : null;
  const sizeText = sizeTextOf(description);
  return (sizeText ? unitPrice(withStated(name, sizeText), price) : null)
    || unitPrice(name, price)
    || (unitInfo ? unitPrice(`${name} ${unitInfo}`, price) : null);
}

/** One piece of a pack or of a «1+1», from the same text its unit price came from. A price per kilo buys no pack. */
export function offerPiecePrice(o: PricedText, unit: UnitPrice | null): PiecePrice | null {
  if (isPerKilo(o.description)) return null;
  const price = paidEach(o);
  const sizeText = sizeTextOf(o.description);
  const piece = (sizeText ? piecePrice(withStated(o.name, sizeText), price, unit) : null)
    || piecePrice(o.name, price, unit)
    || (o.unitInfo ? piecePrice(`${o.name} ${o.unitInfo}`, price, unit) : null);
  if (piece) return piece;
  const gift = giftOffer(o.name, o.description);
  return gift && price && (unit?.per === 'κιλό' || unit?.per === 'λίτρο') ? { units: gift.take, value: Math.round(price * 100) / 100 } : null;
}

const ONE_SIZE = /(\d{1,3}\s*(?:τμχ\.?|τεμ[α-ω]*\.?)?\s*[x×χ*]\s*)?((\d+(?:[.,]\d+)?)\s*(ml|lt|l|gr|g|γρ|kg))(?![a-zα-ω])/;

/**
 * What is in the pack, when the price per kilo or litre the STORE prints proves
 * that the name was read wrong: «Μπάρες 4τεμ 35gr» at 3,52 € and 25,14 €/κιλό is
 * «4x35gr», «Τορτίγιες 6x375gr» at 1,75 € and 4,67 €/κιλό is «375gr», the water
 * «Ecosix 1.5lt» at 0,19 €/λίτρο is «6x1.5lt». Null when our reading agrees and
 * when the store's number fits no reading (cans: it counts the drained weight).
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
  const size = n.match(ONE_SIZE);
  const one = size && netQuantity(size[2]);
  if (!size || !one) return null;
  const text = size[2].replace(/\s+/g, '');
  if (fits(one.qty)) return text;
  const pieces = Math.round(real / one.qty);
  if (pieces < 2 || pieces > 24 || slack * pieces >= 0.5 || !fits(pieces * one.qty)) return null;
  // A count in the name must be the one the price proves.
  const counted = parsePack(name);
  return counted && counted.via !== 'gift' && counted.units !== pieces ? null : `${pieces}x${text}`;
}

/** Does the name itself say how much is in the pack? */
export const statesSize = (name: string): boolean => netQuantity(name) !== null;
