// Pack-size detection — guards against multipack offers being treated as, or
// compared against, single units. A My Market "Βεργίνα Μπίρα Κουτί 330ml
// (9+3 Δώρο)" (12 cans, 7.49€) must not be matched to / compared with a single
// "ΒΕΡΓΙΝΑ ΜΠΥΡΑ ΚΟΥΤΙ 330ML" — otherwise a 12-pack price reads as a single-can
// price and cross-chain comparison shows an absurd difference.
//
// Pure + strip-safe so the .mjs resolver and the .ts server actions both import
// it (no enums/namespaces/decorators).
import { sameNetSize } from './pack-info.ts';

/**
 * How many sellable units the name implies.
 *   "5+1 Δώρο"  -> 6   (multibuy bundle)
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
  if (!name) return 1;
  const t = name.toLowerCase();
  let m: RegExpMatchArray | null;
  // The first number must not be glued to a word ("SPF50+ 40ml" is a sun
  // factor, not a 50+40 multibuy) — found auditing mappings 2026-06-12.
  if ((m = t.match(/(?<![a-zα-ωά-ώ0-9])(\d+)\s*\+\s*(\d+)/))) return parseInt(m[1], 10) + parseInt(m[2], 10);
  // Greek «Χ» too (Γαλαξίας: «4Χ100ΓΡ.» is the 4x100g pack, 2026-12-06).
  if ((m = t.match(/(?<![a-zα-ωά-ώ0-9])(\d+)\s*[x×*χ]\s*\d+/))) return parseInt(m[1], 10);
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
// (pack-info.ts parses the same tokens for the €/τεμ. line; this stays
// self-contained so .mjs scripts can import packaging.ts on its own.)
//
// Doses count as pieces (2026-11-22): «21 κάψουλες», «21Mεζ», «65 πλύσεις»,
// «60 tabs» all state how many washes the pack holds, and the AI comparison
// check found Ariel Pods «21 κάψουλες» shown as the same item as «40 Μεζ.»
// and «29μεζ» because none of those words were read. «8άρι» is 8 pieces.
// Chains type «μεζ» with a Latin M or e («Mεζ», «mez»), hence [μm][εe][ζz].
const PIECE_UNIT = String.raw`(?:τεμαχια|τεμ\.?|τμχ|ρολα|ρολοι|ρολ\.?|pcs|καψουλες|καψ\.?|caps|tabs|ταμπλετες|[μm][εe][ζz](?:ουρες)?\.?|πλυσεις|αρι)`;
const PIECES_MULTI_RE = new RegExp(String.raw`(\d{1,3})\s*[x*×χ]\s*(\d{1,3})\s*${PIECE_UNIT}(?![α-ωa-z])`);
// «60+20 μεζ» = 80: the bonus is part of the pack.
const PIECES_PLUS_RE = new RegExp(String.raw`(?<![a-zα-ω0-9])(\d{1,3})\s*\+\s*(\d{1,3})\s*${PIECE_UNIT}(?![α-ωa-z])`);
const PIECES_RE = new RegExp(String.raw`(\d{1,3})\s*${PIECE_UNIT}(?![α-ωa-z])`);

export function statedPieces(name: string | null | undefined): number | null {
  if (!name) return null;
  const n = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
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
    const total = parseInt(one[1], 10);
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

export function samePack(a: string | null | undefined, b: string | null | undefined): boolean {
  const sa = statedPieces(a);
  const sb = statedPieces(b);
  if (sa !== null && sb !== null) return sa === sb;
  const pa = packCount(a);
  const pb = packCount(b);
  if (sa !== null && sa === pb) return true;
  if (sb !== null && sb === pa) return true;
  return pa === pb;
}
