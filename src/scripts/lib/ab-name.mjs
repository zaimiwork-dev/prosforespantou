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

export function abItemName(p) {
  const name = nameWithBrand(p?.name, p?.manufacturerName);
  if (!name || p?.price?.unitCode !== 'kilogram') return name;
  const w = String(p.price.supplementaryPriceLabel2 ?? '').replace(/\s+/g, ' ').trim();
  if (!WEIGHT_RE.test(w) || STATES_WEIGHT_RE.test(name)) return name;
  return `${name} ${w.startsWith('~') ? w : `~${w}`}`;
}
