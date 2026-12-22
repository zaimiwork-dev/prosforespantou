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
import { netQuantity, piecePrice, prettySize, splitNameAndSize, unitPrice, type PiecePrice, type UnitPrice } from './pack-info.ts';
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
  return { title: parts.title, size: prettySize(parts.size ?? sizeTextOf(description)) };
}

export type PricedText = {
  name: string;
  price: number | null | undefined;
  description?: string | null;
  unitInfo?: string | null;
};

/** €/κιλό, €/λίτρο, €/τεμ. … of an offer: the store's statement, then its name, then the product record. */
export function offerUnitPrice({ name, price, description, unitInfo: record }: PricedText): UnitPrice | null {
  // «Το κιλό» on the product record is one store's way of selling it; this
  // offer may be a pack of it at another store.
  const unitInfo = isPerKilo(record) ? null : record;
  if (isPerKilo(description)) return price && price > 0 ? { per: 'κιλό', value: Math.round(price * 100) / 100 } : null;
  const sizeText = sizeTextOf(description);
  return unitPrice(name, price)
    || (sizeText ? unitPrice(`${name} ${sizeText}`, price) : null)
    || (unitInfo ? unitPrice(`${name} ${unitInfo}`, price) : null);
}

/** One piece of a pack, from the same text its unit price came from. A price per kilo buys no pack. */
export function offerPiecePrice(o: PricedText, unit: UnitPrice | null): PiecePrice | null {
  if (isPerKilo(o.description)) return null;
  const sizeText = sizeTextOf(o.description);
  return piecePrice(o.name, o.price, unit)
    || (sizeText ? piecePrice(`${o.name} ${sizeText}`, o.price, unit) : null)
    || (o.unitInfo ? piecePrice(`${o.name} ${o.unitInfo}`, o.price, unit) : null);
}

/** Does the name itself say how much is in the pack? */
export const statesSize = (name: string): boolean => netQuantity(name) !== null;
