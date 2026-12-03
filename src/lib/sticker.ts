// The red badge text on an offer card: the store's own sticker («SUPER ΤΙΜΗ»,
// «1+1», «−25%»), never a pack size. Lidl writes the size where other stores
// write stickers («650 g», «4 x 85 g», «Το κιλό»), and the card showed «162 G
// (9 ΤΕΜ.)» as a promo badge (persona test round 2, 2026-12-03).
// Pure and strip-safe: the API contract (lib/api/deal-card) and the site cards
// use the same rule.

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const SIZE_TEXT = /^(?:καθε\s+συσκ\.?\s*)?(?:\d+\s*[x×χ*]\s*)?\d+(?:[.,]\d+)?\s*(?:g|gr|γρ|kg|κιλ[οα]?|ml|l|lt|λ|λιτρ[οα]?|τεμ\.?|τμχ|μεζ\.?)(?=[^a-zα-ω]|$)/;
const PER_UNIT_TEXT = /^(?:το|ανα)\s+(?:κιλο|λιτρο|τεμαχιο)$/;

// True when the text only states a size or a selling unit.
export function isSizeText(text: string | null | undefined): boolean {
  const t = fold((text ?? '').trim());
  return t.length > 0 && (SIZE_TEXT.test(t) || PER_UNIT_TEXT.test(t));
}

// The sticker to print, or null (absent, too long to be a sticker — the same
// 24-character rule as before —, or only a size).
export function stickerText(description: string | null | undefined): string | null {
  const s = description?.trim();
  return s && s.length <= 24 && !isSizeText(s) ? s : null;
}
