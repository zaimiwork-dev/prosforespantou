// The name an AB item is stored under — one rule for the offers adapter and
// the catalogue, so a name never flips between their runs.
import { nameWithBrand } from './item-barcodes.mjs';

// AB sells loose meat, fish and fruit by the kilo (`price.unitCode`
// 'kilogram'): the price is for a pack of about «~900 γρ» (price.
// supplementaryPriceLabel2) and the name states no weight — so no €/κιλό could
// be worked out and a shopper could not tell what 11,35 € buys (persona round
// 6: «Πόσο ζυγίζει;»). The approximate weight goes at the end of the name,
// with its «~», where the shared unit-price reader finds it.
const WEIGHT_RE = /^~?\s*\d+(?:[.,]\d+)?\s*(?:γρ|gr|g|κιλ|kg)\.?$/i;
const STATES_WEIGHT_RE = /\d+(?:[.,]\d+)?\s*(?:γρ|gr|g|κιλ|kg|kgr)(?![a-zα-ωά-ώ])/i;

/** null: ΑΒ lists the item before it has named it (17 stood in the app as «MISKO .», 2026-12-25). */
export function abItemName(p) {
  if (!/\p{L}/u.test(p?.name ?? '')) return null;
  const name = nameWithBrand(p.name, p.manufacturerName);
  if (!name || p?.price?.unitCode !== 'kilogram') return name;
  const w = String(p.price.supplementaryPriceLabel2 ?? '').replace(/\s+/g, ' ').trim();
  if (!WEIGHT_RE.test(w) || STATES_WEIGHT_RE.test(name)) return name;
  return `${name} ${w.startsWith('~') ? w : `~${w}`}`;
}

// Latin capitals typed inside Greek words («Super Tιμή»): the Greek letter.
const LOOKALIKE = { A: 'Α', B: 'Β', E: 'Ε', H: 'Η', I: 'Ι', K: 'Κ', M: 'Μ', N: 'Ν', O: 'Ο', P: 'Ρ', T: 'Τ', X: 'Χ', Y: 'Υ', Z: 'Ζ' };
const greekText = (s) =>
  String(s ?? '')
    .replace(/[ABEHIKMNOPTXYZ](?=[α-ωά-ώ])/g, (c) => LOOKALIKE[c])
    .replace(/(\d)\.(\d)/g, '$1,$2') // AB writes «1.99€»; Greek is «1,99€»
    .replace(/\s+/g, ' ')
    .trim();
const hasGreek = (s) => /[α-ωά-ώΑ-Ω]/.test(s);

// «Προσφορά μόνο για μέλη AB Plus: …»: only holders of the store's card get it.
// ΑΒ writes it on its points; whether a price promotion ever says it was not seen
// (12-24: ab.gr refuses this PC). The run counts them, and the card would say so.
export const forMembersOnly = (pr) => /^Προσφορά μόνο για μέλη/i.test(greekText(pr?.simplePromotionMessage));

/** The price promotion the card speaks of: one for everyone when there is one. */
export function priceDeal(promos, isPrice) {
  const deals = promos.filter(isPrice);
  const forAll = deals.find((pr) => !forMembersOnly(pr));
  return { deal: forAll ?? deals[0] ?? null, members: deals.length > 0 && !forAll };
}

// The sticker for an AB price promotion with no struck-through price. It was
// the promotion's TYPE — 68 cards said «GROCERY BUY X GET Y FREE» (persona r6).
// «1+1 Δώρο» from the counts; else AB's own title when it is Greek
// («Κέρδος 17%», «-30% στα 2»); else its Greek message without the
// «Προσφορά για όλους:» lead-in; else nothing (the card says «ΠΡΟΣΦΟΡΑ»).
export function abSticker(pr) {
  if (!pr) return null;
  const q = Number(pr.qualifyingCount);
  const f = Number(pr.freeCount);
  if (/buy x get y free/i.test(pr.promotionType ?? '') && f >= 1 && q > f) return `${q - f}+${f} Δώρο`;
  const title = greekText(pr.title || pr.description);
  if (title && hasGreek(title) && title.length <= 24) return title;
  const msg = greekText(pr.simplePromotionMessage).replace(/^Προσφορά (?:για όλους|μόνο για μέλη AB Plus)\s*:\s*/i, '');
  if (msg && hasGreek(msg) && msg.length <= 24) return msg.charAt(0).toLocaleUpperCase('el') + msg.slice(1);
  return null;
}
