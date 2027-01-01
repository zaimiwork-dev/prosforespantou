// The red badge text on an offer card: the store's own sticker («SUPER ΤΙΜΗ»,
// «1+1», «−25%»), never a pack size. Lidl writes the size where other stores
// write stickers («650 g», «4 x 85 g», «Το κιλό»), and the card showed «162 G
// (9 ΤΕΜ.)» as a promo badge (persona test round 2, 2026-12-03). Same for what
// the price is for: «Κάθε συσκευασία» was a red badge on 53 offers (12-22).
// Pure and strip-safe: the API contract (lib/api/deal-card) and the site cards
// use the same rule.

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/(\d\s*)κg/g, '$1kg'); // «Συσκ. 3 Κg» with a Greek Κ

const SIZE_TEXT = /^(?:(?:καθε\s+|η\s+)?συσκ(?:\.|ευασια)?\s*)?~?\s*(?:\d+\s*[x×χ*]\s*)?\d+(?:[.,]\d+)?\s*(?:g|gr|γρ|kg|κιλ[οα]?|ml|l|lt|λ|λιτρ[οα]?|τεμ(?:αχι[αο]|\.)?|τμχ|μεζ\.?)(?=[^a-zα-ω]|$)/;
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
  const s = withoutSoldOut(description);
  if (!s) return { sticker: null, unit: null };
  if (isSizeText(s)) return { sticker: null, unit: s };
  const at = s.lastIndexOf(NOTE_SEPARATOR);
  const unit = at > 0 ? s.slice(at + NOTE_SEPARATOR.length) : '';
  return isSizeText(unit) ? { sticker: s.slice(0, at), unit } : { sticker: s, unit: null };
}

// Not to be had from the store's e-shop now, still on offer in its shops (2026-12-31: a
// store takes a sold-out item off its lists, and the offer with it, though the item's own
// page keeps the price and the leaflet runs on). Written before everything else the offer
// says, by the importers (scripts/lib/off-the-list), and gone with the first reading that
// finds the item back on its shelf.
export const SOLD_OUT_ONLINE = 'Εξαντλημένο online';
const SOLD_OUT = /^εξαντλημένο\s+online(?:\s*·\s*|$)/i;
export const isSoldOutOnline = (description: string | null | undefined): boolean => SOLD_OUT.test(description?.trim() ?? '');
/** What the offer says besides that. */
export const withoutSoldOut = (description: string | null | undefined): string | null => description?.trim().replace(SOLD_OUT, '') || null;
export const withSoldOut = (description: string | null | undefined): string =>
  [SOLD_OUT_ONLINE, withoutSoldOut(description)].filter(Boolean).join(NOTE_SEPARATOR);

// What to know before going for a price: that the e-shop has none left (above), or
// what it asks for, when not everyone pays it at the till: the store's own
// programme («Με Lidl Plus, έως 3 συσκευασίες · 1 Kg» → «Με Lidl Plus», «Με ΑΒ
// Plus · 1+1 Δώρο» → «Με ΑΒ Plus»), or its e-shop («Μόνο online»; My Market's
// «WEB ONLY», 2026-12-24: a toothbrush at 4,99 € instead of 74,99 € that stands on
// no shelf). It is printed first on the line under the name, wherever the price is
// (lib/offer-unit cardLines); lib/offer-kinds keeps such a price out of the
// comparisons.
export const ONLINE_ONLY = 'Μόνο online';
const CONDITION = /^(?:με\s+(?:Lidl|[ΑA][ΒB])\s+Plus|μόνο\s+online)(?=$|\s*[,·])/i;
// Not in every shop of the store (Μασούτης, ΑΒ, Γαλαξίας). As the red badge it was cut to
// «ΕΠΙΛΕΓΜΕΝΑ Κ…» over the photo (persona test r9, 2026-12-31): it is something to know, not a deal.
export const SOME_SHOPS = 'Σε επιλεγμένα καταστήματα';
const SOME = /^(?:σε\s+)?επιλεγμένα\s+καταστήματα(?=$|\s*[,·])/i;
export function priceCondition(description: string | null | undefined): string | null {
  const said = withoutSoldOut(description) ?? '';
  const asks = SOME.test(said) ? SOME_SHOPS : said.match(CONDITION)?.[0] ?? null;
  if (!isSoldOutOnline(description)) return asks;
  return asks ? `${asks}, εξαντλημένο online` : SOLD_OUT_ONLINE;
}

/** What those words mean for someone about to go there, for the offer's own page. */
export function conditionHelp(condition: string | null | undefined): string | null {
  if (!condition) return null;
  const out: string[] = [];
  if (/επιλεγμένα/i.test(condition)) out.push('Δεν ισχύει σε όλα τα καταστήματα. Ρώτα στο δικό σου πριν πας.');
  if (/μόνο online/i.test(condition)) out.push('Ισχύει στο e-shop, όχι στο ράφι.');
  if (/εξαντλημένο/i.test(condition)) out.push('Στο e-shop έχει τελειώσει. Στο κατάστημα μπορεί να υπάρχει ακόμα.');
  return out.join(' ') || null;
}

/** The name with those words, for a place that has no second line. */
export function nameWithNote(name: string, description: string | null | undefined): string {
  const note = priceCondition(description);
  return note ? `${name} (${note.charAt(0).toLocaleLowerCase('el')}${note.slice(1)})` : name;
}

// «SUPER ΤΙΜΗ» stands on five of every six offers of My Market: a slogan. Like our own old
// «ΠΡΟΣΦΟΡΑ» it tells a shopper nothing (owner 2027-01-01: fewer words).
const SLOGAN = /^super\s+[τt][ιi][μm][ηήh]$/i;
export const isSlogan = (sticker: string | null | undefined): boolean => SLOGAN.test(sticker?.trim() ?? '');

/**
 * What the store's note still has to say on a page that shows its `badge` on the photo and its
 * condition beside the size: «Με Lidl Plus, έως 4 Kg» → «Έως 4 Kg», «1 + 1 δώρο» under the
 * badge «1 + 1 ΔΩΡΟ» → null.
 */
export function noteLeft(note: string | null | undefined, badge: string | null | undefined): string | null {
  const said = (note ?? '').trim().replace(CONDITION, '').replace(SOME, '').replace(/^[\s,·]+/, '');
  if (!said || isSlogan(said)) return null;
  const plain = (s: string) => s.toLocaleUpperCase('el').replace(/−/g, '-').replace(/\s+/g, '');
  if (badge && plain(badge).includes(plain(said))) return null;
  // ΑΒ writes «2 προϊόντα _ 68 AB Plus πόντοι». Plain toUpperCase: the Greek one drops the accent of «Έως».
  return (said.charAt(0).toUpperCase() + said.slice(1)).replace(/\s_\s/g, ': ');
}

// The sticker to print, or null (absent, too long to be a sticker — the same
// 24-character rule as before —, or only a size).
export function stickerText(description: string | null | undefined): string | null {
  const s = splitNote(description).sticker;
  return s && s.length <= 24 && !SOME.test(s) ? s : null;
}
