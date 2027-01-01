// Pack-size detection — guards against multipack offers being treated as, or
// compared against, single units. A My Market "Βεργίνα Μπίρα Κουτί 330ml
// (9+3 Δώρο)" (12 cans, 7.49€) must not be matched to / compared with a single
// "ΒΕΡΓΙΝΑ ΜΠΥΡΑ ΚΟΥΤΙ 330ML" — otherwise a 12-pack price reads as a single-can
// price and cross-chain comparison shows an absurd difference.
//
// Pure + strip-safe so the .mjs resolver and the .ts server actions both import
// it (no enums/namespaces/decorators).
import { countAfterSize, eggCount, foldSizes, giftPacks, netQuantity, packWord, sameNetSize, sameTin, sameTotalWeight } from './pack-info.ts';

// «5x330ml +1 Δώρο» (Σκλαβενίτης, Bazaar) is the pack Μασούτης writes «330ml.
// 5+1Δώρο»: six cans. Read as five, no beer or soda with a free can was ever
// compared (2026-12-24: 26 offers of Σκλαβενίτης). The word «δώρο» is needed:
// «110x200+30cm» is a sheet.
const PACK_AND_GIFT_RE = /(?<![a-zα-ωά-ώ0-9])(\d{1,2})\s*[x×*χ]\s*\d+(?:[.,]\d+)?\s*[a-zα-ω]*\.?\s*\(?\s*\+\s*(\d{1,2})\s*(?:τεμ\.?|τμχ\.?)?\s*(?:δ[ωώ]ρ|free)/;

// «6x330ml», «6 μπάρες*23,5g», «2 τμχ Χ 225γρ». Not «10 φακελάκια x 1gr»: tea is sold
// by the box, and the next store's name for it counts nothing.
const TIMES_RE = /(?<![a-zα-ω0-9])(\d+)\s*(?:τμχ\.?|τεμ[α-ω]*\.?|μπαρ[α-ω]*)?\s*[x×*χ]\s*\d+/;
// «9+3 Δώρο», «5 + 1», «3+ 1 δώρο». The first number must not be glued to a word
// («SPF50+ 40ml» is a sun factor, not a 50+40 multibuy — found auditing mappings
// 2026-06-12). A size after the plus is no count either: «55+ 50ml» is an age (a
// cream for 105 pieces matched no other store), «400+100 ml» one bottle of 500
// (2026-12-24). Nor is «Spiderman 3+ 2τεμ», an age again.
const SUM_RE = /(?<![a-zα-ω0-9])(\d+)(?:\s*\+|\s+\+\s+|\+\s+(?!\d+\s*(?:τεμ|τμχ)))(?=\d)(\d+)(?![\d.,]|\s*(?:ml|cl|lt|l|gr|g|γρ|kg|κιλ[οα]?)(?![a-zα-ω]))/;

// «58x72», «60x90cm», «48x34x17»: a bag, a towel and a box have a size in centimetres.
// Read as 58 packs, ELEF's bags were compared with nobody's, and napkins of 33 and
// 30 cm counted as the same (2026-12-24: 975 names). Without «cm» both numbers are
// twenty or more: «6x23» is six bars.
const CM = String.raw`(\d{1,3}(?:[.,]\d+)?)`;
const BY = String.raw`\s*(?:cm|εκ|mm)?\.?\s*[x×*χ]\s*`;
const IN_CM_RE = new RegExp(String.raw`(?<![a-zα-ω\d]|\d[.,])${CM}${BY}${CM}(?:${BY}${CM})?\s*(cm|εκ|ek|mm|μμ)(?![a-zα-ω])`);
const NO_UNIT_RE = new RegExp(String.raw`(?<![a-zα-ω\d]|\d[.,])${CM}${BY}${CM}(?:${BY}${CM})?(?![\d.,]*\s*(?:ml|lt|l|gr?|γρ?|kg|κιλ|τεμ|τμχ|pcs|μεζ|φυλλ|αδ)|\d)`);

/** The sides of a thing in centimetres, longest first; null when the name states none. */
export function dimensions(name: string | null | undefined): number[] | null {
  const n = foldSizes(name ?? '');
  const inCm = n.match(IN_CM_RE);
  const m = inCm ?? n.match(NO_UNIT_RE);
  if (!m) return null;
  const sides = m.slice(1, 4).filter((s) => s !== undefined).map((s) => parseFloat(s.replace(',', '.')) / (inCm && /mm|μμ/.test(m[4]) ? 10 : 1));
  if (!inCm && sides.slice(0, 2).some((s) => s < 20)) return null;
  return sides.sort((x, y) => y - x);
}

const sameDimensions = (a: number[], b: number[]): boolean =>
  a.slice(0, b.length).every((side, i) => Math.abs(side - b[i]) <= 0.05 * Math.max(side, b[i]));

/**
 * How many sellable units the name implies.
 *   "5+1 Δώρο"  -> 6   (multibuy bundle)
 *   "5x330ml +1 Δώρο" -> 6
 *   "6x330ml"   -> 6   (also handles × and the Greek "*" multiplier)
 *   otherwise   -> 1
 *
 * Deliberately only counts multibuy (N+M) and multiply (N×M) patterns — these
 * are how multipacks are written and they appear in BOTH names when a pair is
 * genuinely the same pack. A bare "Nτεμ" (piece count) is intentionally NOT
 * used: the canonical Wolt name often omits it, which would false-flag matching
 * single-pack pairs as different.
 */
export function packCount(name: string | null | undefined): number {
  // «53+ 6Τμχ» is not 59, nor «10x53-63γρ.» ten boxes: eggs only state pieces.
  if (!name || eggCount(name)) return 1;
  // Through the size reader's letters: «Metaxa 5* 700ml» is a brandy of five stars,
  // not five bottles, and was compared with nobody's (2026-12-24).
  const t = foldSizes(name);
  let m: RegExpMatchArray | null;
  if ((m = t.match(PACK_AND_GIFT_RE))) return parseInt(m[1], 10) + parseInt(m[2], 10);
  if ((m = t.match(SUM_RE))) return parseInt(m[1], 10) + parseInt(m[2], 10);
  // Greek «Χ» too (Γαλαξίας: «4Χ100ΓΡ.» is the 4x100g pack, 2026-12-06).
  if ((m = t.match(TIMES_RE)) && !dimensions(name)) return parseInt(m[1], 10);
  return 1;
}

// Pieces a name STATES outright: «30τεμ.», «12 ρολά», «4x12τεμ» (= 48).
// null when the name says nothing, which is the common case — one chain
// omitting the count must never look like a different pack.
//
// This is the piece count packCount() deliberately refuses to use for
// matching (see above). It is safe HERE because it only ever fires when both
// sides state a count: 2026-09-16 found Fairy Platinum 19τεμ and 30τεμ under
// one Product, priced 8.99€ and 17.98€, rendering as each other's rival.
// (pack-info.ts parses the same tokens for the €/τεμ. line; both
// read the letters through foldSizes.)
//
// Doses count as pieces (2026-11-22): «21 κάψουλες», «21Mεζ», «65 πλύσεις»,
// «60 tabs» all state how many washes the pack holds, and the AI comparison
// check found Ariel Pods «21 κάψουλες» shown as the same item as «40 Μεζ.»
// and «29μεζ» because none of those words were read. «8άρι» is 8 pieces.
// Chains type «μεζ» with a Latin M or e («Mεζ», «mez»), hence [μm][εe][ζz].
// «6ΑΔΑ», «20 Φακελάκια», «7Sac» and Γαλαξίας' «LIPTON … 20Τ» (not «15 Τ.Μ.») too:
// Pepsi, Σουρωτή, Lipton and the eggs were compared with nobody (2026-12-24).
const PIECE_UNIT = String.raw`(?:τεμ(?:αχι[α-ω]*)?\.?|τμχ|αδ(?:α|ες)|φακ(?:ελλ?(?:ακια|ακιων|ων|οι|α)|\.)?|πυραμιδ(?:ες|ων)|sac(?:hets?)?|τ(?!\.?\s?μ)|κυβοι|ρολα|ρολοι|ρολ\.?|pcs|καψουλες|καψ\.?|caps|tabs|ταμπλετες|[μm][εe][ζz](?:ουρες)?\.?|πλυσεις|αρι)`;
const PIECES_MULTI_RE = new RegExp(String.raw`(\d{1,3})\s*[x*×χ]\s*(\d{1,3})\s*${PIECE_UNIT}(?![α-ωa-z])`);
// «60+20 μεζ» = 80: the bonus is part of the pack.
// «Spiderman 3+ 2τεμ» is an age.
const PIECES_PLUS_RE = new RegExp(String.raw`(?<![a-zα-ω0-9])(\d{1,3})(?:\+|\s\+\s)(\d{1,3})\s*${PIECE_UNIT}(?![α-ωa-z])`);
const PIECES_RE = new RegExp(String.raw`(?<!\d|(?<![a-zα-ω])(?:νο|no)\.?\s?)(\d{1,3})\s*${PIECE_UNIT}(?![α-ωa-z])`);

export function statedPieces(name: string | null | undefined): number | null {
  if (!name) return null;
  const eggs = eggCount(name);
  if (eggs) return eggs;
  const n = foldSizes(name);
  const packs = packWord(n); // «9Τ.10ΑΔΑ»: ten packets, as everyone counts them
  if (packs) return packs;
  const multi = n.match(PIECES_MULTI_RE);
  if (multi) {
    const total = parseInt(multi[1], 10) * parseInt(multi[2], 10);
    if (total >= 2 && total <= 500) return total;
  }
  const plus = n.match(PIECES_PLUS_RE);
  if (plus) {
    const total = parseInt(plus[1], 10) + parseInt(plus[2], 10);
    if (total >= 2 && total <= 500) return total;
  }
  const one = n.match(PIECES_RE);
  if (one) {
    const pieces = parseInt(one[1], 10);
    const total = pieces * giftPacks(n, pieces);
    if (total >= 2 && total <= 500) return total;
  }
  return null;
}

/**
 * True when two names carry the same pack size (so prices are comparable).
 *
 * packCount() is the old gate and still decides when neither name spells out
 * a piece count. A stated count is stronger evidence and overrides it, which
 * fixes both directions seen in the wild (CI resolver run, 2026-09-16):
 *   «…330ml 6τεμ»          vs «…KOYTI 6*330ML»    → 6 = 6, the same six-pack
 *   «…90Χ60cm 15τεμ»       vs «…90x60cm 15 Τεμάχια»
 *       — packCount reads the Latin-x dimension as a 90-pack and the Greek-Χ
 *         one as a single, so it disagreed with itself over a printed size;
 *         both names say 15 pieces, and that is what matters.
 * A name that states nothing is never blocked by one that does.
 */
// Same pieces AND same net weight/volume (lib/pack-info sameNetSize): what
// every comparison row must pass (persona test round 2: a 1kg tub priced beside
// 500g tubs filed on the same product).
export function sameSize(a: string | null | undefined, b: string | null | undefined): boolean {
  return samePack(a, b) && sameNetSize(a, b);
}

/**
 * The same pack, for two items one barcode joins (lib/item-links groups): there the
 * names only word it, «2x160g» or the drained «2x112g», «1460ml» or «2x730ml».
 */
export function sameProvenPack(a: string | null | undefined, b: string | null | undefined): boolean {
  return sameSize(a, b) || sameTin(a, b) || sameTotalWeight(a, b, true);
}

// «Spritz 200ml 3τεμ» is three bottles; «2τεμ 300g» is two pizza bases that weigh
// 300 g together. Only the count after the size multiplies it, and not to eight
// kilos: «Πίτες 820gr 10τμχ» says how many are inside.
const PACK_OF_SIZE_RE = /(\d+(?:[.,]\d+)?)\s*(ml|cl|lt|l|gr?|γρ?|kg)\.?\)?\s*,?\s*\(?(\d{1,2})\s*(?:τεμ|τμχ|αδ[αε])/;
const packOfSize = (name: string | null | undefined): boolean => {
  const m = foldSizes(name ?? '').match(PACK_OF_SIZE_RE);
  if (!m || Number(m[3]) < 2) return false;
  return !/^[gγ]/.test(m[2]) || Number(m[1].replace(',', '.')) * Number(m[3]) <= 5000;
};
const oneOfSize = (name: string | null | undefined): boolean => statedPieces(name) === null && packCount(name) === 1 && netQuantity(name) !== null;

/**
 * The same, where the names alone decide WHICH product an item is. A box of four
 * bags of rice «4x125g» and the loose «500g» weigh the same and are two products;
 * only a barcode says that «500g» is one store's word for the four bags. Nor is
 * «200ml 3τεμ» the next store's «200ml»: Aperol Spritz, three for 8,80 € beside one
 * for 3,45 € (2026-12-25: five of the six such pairs without a barcode were wrong).
 */
export function sameSizeByName(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!samePieces(a, b) || !sameNetSize(a, b)) return false;
  if ((packOfSize(a) && oneOfSize(b)) || (packOfSize(b) && oneOfSize(a))) return false;
  // A towel that states no centimetres may be any of them; twenty bags and twenty bags agree.
  return !dimensions(a) === !dimensions(b) || (statedPieces(a) !== null && statedPieces(b) !== null);
}

export function samePack(a: string | null | undefined, b: string | null | undefined): boolean {
  // «4x125g» at one store is «500g» at the next (2026-12-24: 130 pairs with one
  // barcode were never compared). Not «5x50g» and «3τεμ 250g».
  const saysNothing = (name: string | null | undefined) => statedPieces(name) === null && packCount(name) === 1;
  return samePieces(a, b) || ((saysNothing(a) || saysNothing(b)) && sameTotalWeight(a, b));
}

function samePieces(a: string | null | undefined, b: string | null | undefined): boolean {
  const [da, db] = [dimensions(a), dimensions(b)];
  if (da && db && !sameDimensions(da, db)) return false;
  const sa = statedPieces(a);
  const sb = statedPieces(b);
  if (sa !== null && sb !== null) return sa === sb;
  const pa = packCount(a);
  const pb = packCount(b);
  // «1,5lt x 6» may be a carton, but not when the next store says six too.
  if (sa !== null && (sa === pb || sa === countAfterSize(b))) return true;
  if (sb !== null && (sb === pa || sb === countAfterSize(a))) return true;
  // «PEPSI 6ΑΔΑ 330ML» is never the single «330ml». «Zewa Softis», which states
  // no size at all, has no opinion on the «10άδα».
  const single = (name: string | null | undefined, pieces: number | null) => pieces === null && netQuantity(name) !== null;
  if ((single(b, sb) && packWord(foldSizes(a ?? ''))) || (single(a, sa) && packWord(foldSizes(b ?? '')))) return false;
  return pa === pb || (pa > 1 && pa === countAfterSize(b)) || (pb > 1 && pb === countAfterSize(a));
}

/**
 * «650g +20% Δωρεάν Προϊόν» → «650g +130g Δωρεάν Προϊόν», for the AI that compares names: it
 * called that and «650gr +130gr Δωρεάν» two products, and the same chicken breast was 9,85 € and
 * «φθηνότερο» at one store while the app had it at 8,60 € (persona test r11, 2027-01-01).
 */
export const giftInGrams = (name: string): string => name.replace(
  /(\d{2,4}) ?(g|gr|γρ|ml)(\.?)( ?\(?\+) ?(\d{1,2}) ?%(?= ?(?:δωρ|free|επιπλ))/iu,
  (_, size, unit, dot, plus, part) => `${size}${unit}${dot}${plus}${Math.round(Number(size) * Number(part) / 100)}${unit}`,
);
