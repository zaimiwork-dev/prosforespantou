// The red badge text on an offer card: the store's own sticker («SUPER ΤΙΜΗ»,
// «1+1», «−25%»), never a pack size. Lidl writes the size where other stores
// write stickers («650 g», «4 x 85 g», «Το κιλό»), and the card showed «162 G
// (9 ΤΕΜ.)» as a promo badge (persona test round 2, 2026-12-03). Same for what
// the price is for: «Κάθε συσκευασία» was a red badge on 53 offers (12-22).
// Pure and strip-safe: the API contract (lib/api/deal-card) and the site cards
// use the same rule.

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/(\d\s*)κg/g, '$1kg'); // «Συσκ. 3 Κg» with a Greek Κ

const SIZE_TEXT = /^(?:(?:καθε\s+|η\s+)?συσκ(?:\.|ευασια)?\s*)?~?\s*(?:\d+\s*[x×χ*]\s*)?\d+(?:[.,]\d+)?\s*(?:g|gr|γρ|kg|κιλ[οα]?|ml|l|lt|λ|λιτρ[οα]?|τεμ\.?|τμχ|μεζ\.?)(?=[^a-zα-ω]|$)/;
const PER_UNIT_TEXT = /^(?:το|η|ανα|καθε)\s+(?:κιλο|λιτρο|τεμαχιο|τεμ\.?|συσκευασια|συσκ\.?)$/;

// True when the text only states a size or a selling unit.
export function isSizeText(text: string | null | undefined): boolean {
  const t = fold((text ?? '').trim());
  return t.length > 0 && (SIZE_TEXT.test(t) || PER_UNIT_TEXT.test(t));
}

// An offer can have both a sticker and a unit: «SUPER ΤΙΜΗ · Το κιλό» (written
// by lib/offer-unit withUnitNote), «1+1 Δώρο · 4x35gr». Only a unit or a size
// after the dot splits.
export const NOTE_SEPARATOR = ' · ';
export function splitNote(description: string | null | undefined): { sticker: string | null; unit: string | null } {
  const s = description?.trim();
  if (!s) return { sticker: null, unit: null };
  if (isSizeText(s)) return { sticker: null, unit: s };
  const at = s.lastIndexOf(NOTE_SEPARATOR);
  const unit = at > 0 ? s.slice(at + NOTE_SEPARATOR.length) : '';
  return isSizeText(unit) ? { sticker: s.slice(0, at), unit } : { sticker: s, unit: null };
}

// The sticker to print, or null (absent, too long to be a sticker — the same
// 24-character rule as before —, or only a size).
export function stickerText(description: string | null | undefined): string | null {
  const s = splitNote(description).sticker;
  return s && s.length <= 24 ? s : null;
}
