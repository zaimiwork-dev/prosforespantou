// Link drift (2026-12-17). A 'same' link joins two store ITEM CODES; the names
// stored on it are the ones that were judged. Stores rename and reuse codes,
// and the 11-23 re-key gave some links the code of another item. When a
// code's current name is a different variant or size than the judged one, the
// link now joins two other products — the page showed «Arla cream cheese»
// beside «Παυλίδης chocolate» and Ristretto beside a Lungo. 125 such links
// were found and reviewed by hand on 12-17; this rule finds new ones daily.
//
// The rule is deliberately narrow: only a variant/size change on a side
// counts as drift (a store rewording its name does not), and the link is
// switched off only when the CURRENT names are no longer comparable either.
import { makersMeet } from './makers-meet.ts';
import { areComparableNames, quantityConflict, variantConflict } from './offer-similarity.ts';

// Links a person checked, or a GTIN proved: never switched off here. The
// barcode linker re-checks its own links every night from the stores' data.
export const DRIFT_EXEMPT_MODELS = new Set(['owner', 'barcode', 'claude-opus-5-5']);

export type DriftLink = { model: string; nameA: string; nameB: string };

/** Is a code's current name another variant or size than the one judged? */
export function nameDrifted(judged: string, current: string | null | undefined): boolean {
  if (!current || current === judged) return false;
  return variantConflict(judged, current) || quantityConflict(judged, current);
}

/** Does this link now join two different products? (current = the codes' names today) */
export function linkDrifted(link: DriftLink, currentA: string | null | undefined, currentB: string | null | undefined): boolean {
  if (DRIFT_EXEMPT_MODELS.has(link.model)) return false;
  if (!nameDrifted(link.nameA, currentA) && !nameDrifted(link.nameB, currentB)) return false;
  return !areComparableNames(currentA || link.nameA, currentB || link.nameB);
}

/**
 * A link only the free AI judge made, of two makers (lib/makers-meet). Not a proof that they
 * differ (a maker may stand beside its own brand), so the guard writes «unsure»: no comparison
 * either way. Two makers then and now: «Nestle» was «Nestle» when judged, the store writes
 * «Gerber» today, and the link is right.
 */
export function joinsTwoMakers(link: DriftLink, currentA: string | null | undefined, currentB: string | null | undefined): boolean {
  return link.model.startsWith('openai/') && !makersMeet(link.nameA, link.nameB) && !makersMeet(currentA || link.nameA, currentB || link.nameB);
}
