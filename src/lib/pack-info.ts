// Parse the pack / multibuy quantity out of a chain's offer name, so the UI
// can be honest about what the shelf price actually buys. Chains photograph a
// single can but price the bundle — "Βεργίνα Μπίρα Κουτί 330ml (9+3 Δώρο)" at
// 8.42€ is twelve cans, and 0.70€/τεμ is the number a shopper compares.
//
// Conservative by design: returns null unless a confident pattern matches.
// Pure + strip-safe (no enums) so .mjs scripts can import it if ever needed.

export type PackInfo = {
  units: number;          // total pieces the price buys
  via: 'gift' | 'multipack' | 'count';
};

// NOTE: \b is ASCII-only in JS and never fires next to Greek letters — Greek
// tokens end with an explicit (?=[^α-ωa-z]|$) lookahead instead. Input is
// already lowercased + accent-stripped when these run.
const GIFT_RE = /\(?\s*(\d{1,2})\s*\+\s*(\d{1,2})\s*\)?\s*δ(?:ωρο)?(?=[^α-ωa-z]|$)/;
// «2 τμχ x 225γρ», «10 Τεμάχια x 10gr»: the word between changes nothing.
const MULTIPACK_RE = /(\d{1,3})\s*(?:τμχ\.?|τεμ[α-ω]*\.?)?\s*[x*×χ]\s*\d+(?:[.,]\d+)?\s*(?:ml|lt|l\b|gr|g\b|γρ|kg|κιλ|mez|μεζ|τεμ|φακελ)/;
// «21 κάψουλες» (detergent pods, coffee capsules) are pieces too: without it
// Ariel 21 caps fell back to its product's 29-caps size and showed 0,34 €/τεμ.
// instead of 0,48 (persona test 2026-12-02).
const COUNT_RE = /(\d{1,3})\s*(?:τεμαχι(?:α|ων)|παν(?:ες|ων)(?=[^α-ωa-z]|$)|τεμ\.|τεμ(?=[^α-ωa-z]|$)|τμχ|ρολ(?:α|οι)?(?=[^α-ωa-z]|$)|pcs|καψουλ[α-ως]*|καψ\.|caps(?=[^a-z]|$))/;
// «5x330ml +1 Δώρο»: the gift is extra pieces on top of the multipack — six
// cans, not five (persona test r3: ΦΙΞ showed 1,08 €/τεμ. instead of 0,90).
const PLUS_GIFT_RE = /(?:^|[^\d])\+\s*(\d{1,2})\s*(?:τεμ\.?\s*)?δ(?:ωρο)?(?=[^α-ωa-z]|$)/;
const plusGift = (n: string): number => {
  const m = n.match(PLUS_GIFT_RE);
  const extra = m ? parseInt(m[1], 10) : 0;
  return extra >= 1 && extra <= 24 ? extra : 0;
};
// «3x54τεμ» wipes, «2x52τεμ» nappies: packs × pieces in each = the pieces
// you take home. Counted as 3, Lidl's 162 wipes showed 0,72 €/τεμ. (round 6).
const MULTI_COUNT_RE = /(\d{1,3})\s*[x*×χ]\s*(\d{1,3})\s*(?:τεμ|τμχ|pcs|φυλλ)/;
// «Ariel … Κάψουλες 21Mεζ»: a Latin M before Greek «εζ» (My Market) — read as
// μεζ, or the doses were missed and the catalogue's 29 capsules used (round 6).
// «1Κg», «2,5ΚGR.» with a Greek Κ, and «1kgr» (Γαλαξίας, Lidl): kg. «1κιλό»
// only when glued to its number: callers add a unit word after the name, and
// «320gx12» + «Κιλό» must not read as 12 kilos.
export const foldSizes = (name: string) =>
  name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/mεζ/g, 'μεζ')
    .replace(/(\d\s*)[kκ]gr?(?![a-zα-ω])/g, '$1kg')
    .replace(/(\d)κιλ[οα](?![a-zα-ω])/g, '$1κιλ');
// Toilet/kitchen paper: shoppers compare per roll, not per kilo.
const ROLLS_RE = /(\d{1,3})\s*ρολ(?:α|οι|ο)?(?=[^α-ωa-z]|$)/;

export function parsePack(name: string | null | undefined): PackInfo | null {
  if (!name) return null;
  // Accent-strip so δώρο/δωρο, τεμάχια/τεμαχια match uniformly.
  const n = foldSizes(name);

  // "9+3 Δώρο", "(5+1)Δ", "330ML(5+1)ΔΩΡΟ" — the promo wording is the most
  // explicit statement of what you take home, so it wins over pack-size text.
  const gift = n.match(GIFT_RE);
  if (gift) {
    const units = parseInt(gift[1], 10) + parseInt(gift[2], 10);
    if (units >= 2 && units <= 99) return { units, via: 'gift' };
  }

  // "6x330ml", "3*250γρ", "20x2γρ" — first factor is the piece count.
  const multi = n.match(MULTIPACK_RE);
  if (multi) {
    const units = parseInt(multi[1], 10) + plusGift(n);
    if (units >= 2 && units <= 99) return { units, via: 'multipack' };
  }

  // "52τεμ.", "50 Τεμάχια", "12 ρολά"
  const count = n.match(COUNT_RE);
  if (count) {
    const units = parseInt(count[1], 10);
    if (units >= 2 && units <= 200) return { units, via: 'count' };
  }

  return null;
}

// "8.42€ for 12" → "0.70" (formatted per-unit price), null when senseless.
export function perUnitPrice(price: number | null | undefined, units: number): string | null {
  if (!price || !Number.isFinite(price) || units < 2) return null;
  const per = price / units;
  if (per <= 0) return null;
  return per.toFixed(2);
}

// ===== Net quantity → €/κιλό, €/λίτρο, €/μεζούρα =====
// The shelf-label number Greek supermarkets print and shoppers actually
// compare. Exposes pack-size games: "2x500γρ στα 4€" vs "700γρ στα 3.2€" is
// invisible until both say €/κιλό.

export type UnitPrice = {
  per: 'κιλό' | 'λίτρο' | 'μεζούρα' | 'τεμ.' | '100 τεμ.' | 'ρολό';
  value: number; // €
};

// Weight ranges on diapers/clothing ("Νο4 (9-14kg)", "4-10 ετών 20-35kg") are
// NOT pack sizes — strip them before any size token can match.
// Nappies state the BABY's weight («(6kg-10kg)», «14kg+»), never the pack's:
// compared per piece (round 6: Pampers showed and sorted per kilo). Not
// «πανάκια» (cloths, wipes).
const NAPPY_RE = /(?:^|[^α-ω])(?:πανες|πανα|βρακακι[α-ω]*)(?=[^α-ω]|$)|pampers|babylino|huggies/;
// A capacity, not contents: cups, food boxes, jugs, a trolley «33lt», an
// insulated bag «20lt», tights «40L» (round 6: «Ποτήρια 430ml 36τεμ» came
// first per litre at 0,10 €). Not a glass given with a drink («+Ποτήρι
// Δώρο»): the drink's litres stand. Not «κερί» («Κρέμα Χεριών … Κερί
// Μέλισσας 75ml» is cream).
const CAPACITY_RE = /(?:^|[^α-ω])(?:ποτηρ[α-ω]*|φαγητοδοχει[α-ω]*|φλυτζαν[α-ω]*|κανατ[α-ω]*|καροτσ[α-ω]*|καλσον|ισοθερμικ[α-ω]*)(?=[^α-ω]|$)/;
const GIFT_GLASS_RE = /ποτηρ[α-ω]*\s+δωρο|δωρο\s*:?\s*ποτηρ/;
const RANGE_RE = /\d+(?:[.,]\d+)?\s*[-–]\s*\d+(?:[.,]\d+)?\s*(?:kg|κιλ|gr|g|γρ)/g;
// "12x500ml", "2*500γρ" — total = count × size.
const MULTI_SIZE_RE = /(\d{1,3})\s*(?:τμχ\.?|τεμ[α-ω]*\.?)?\s*[x*×χ]\s*(\d+(?:[.,]\d+)?)\s*(ml|lt|l(?=[^a-zα-ω]|$)|gr|g(?=[^a-zα-ω]|$)|γρ|kg|κιλ)/;
// «1KG+250G ΔΩΡΟ», «500ml + 100ml»: the extra is part of the pack — ΝΩΜΑ rice
// 1kg+250g showed 1,45 €/κιλό instead of 1,16 (persona test round 2).
const PLUS_SIZE_RE = /(\d+(?:[.,]\d+)?)\s*(ml|lt|l|gr|g|γρ|kg|κιλ)\s*\+\s*(\d+(?:[.,]\d+)?)\s*(ml|lt|l|gr|g|γρ|kg|κιλ)(?=[^a-zα-ω]|$)/;
// Lone size: "250γρ.", "1,5lt", "900ml", "1kg" (decimal commas welcome).
// «συσκευασία 1 κιλού», «περίπου 2 κιλών» (Discount Markt) too.
const SIZE_RE = /(\d+(?:[.,]\d+)?)\s*(ml|lt|l(?=[^a-zα-ω]|$)|gr|g(?=[^a-zα-ω]|$)|γρ|kg|κιλ(?:ου|ων)?)(?=[^a-zα-ω]|$)/;
// Laundry doses: "70ΜΕΖ", "24 μεζούρες", "50 πλύσεις" — for detergents the
// per-wash price beats per-liter (concentrates vs diluted).
const DOSES_RE = /(\d{1,3})\s*(?:μεζ|mez|πλυσ)/;
// "τιμή κιλού" / "το κιλό" — the listed price IS already per kilo.
const PER_KILO_RE = /(?:τιμη\s+κιλου|το\s+κιλο|ανα\s+κιλο|\/\s*κιλο)/;

// «1.480ml» is 1480 ml (a Greek thousands dot), not 1,48 ml (mapping audit
// 12-06: «1.480ml» vs «1,48lt» looked like different sizes). Only for small
// units, where 1–99 ml/g would be an odd pack size.
const num = (s: string, unit = '') =>
  /^\d{1,2}[.,]\d{3}$/.test(s) && /^(ml|gr|g|γρ)$/.test(unit) ? parseFloat(s.replace(/[.,]/, '')) : parseFloat(s.replace(',', '.'));
const toBase = (value: number, unit: string): { qty: number; per: 'κιλό' | 'λίτρο' } => {
  if (unit === 'kg' || unit.startsWith('κιλ')) return { qty: value * 1000, per: 'κιλό' };
  if (unit === 'lt' || unit === 'l') return { qty: value * 1000, per: 'λίτρο' };
  if (unit === 'ml') return { qty: value, per: 'λίτρο' };
  return { qty: value, per: 'κιλό' }; // gr/g/γρ
};

// «4τεμ 35gr»: 35 g each or in all? «Μπάρες 4τεμ 35gr» are 4 × 35 g, «Pedigree
// (4 τμχ) 70g» is 70 g in all: no rule about names decides it, so a small
// weight beside a count gives no €/κιλό (bars showed 100 € instead of 25,
// 2026-12-22) but the price of a piece, which is right either way. The same for
// a few pieces written after the weight («Γιαούρτι 170gr 3τεμ»). Bigger ones
// are the total («Τορτίγιες 6τεμ 370gr»), and so are coffee and tea. What a
// store proves comes as «4x35gr» (lib/offer-unit packFromStorePrice).
const DOSE_PACK_RE = /καψουλ|caps|espresso|καφε|τσαι|φακελ|(?:^|[^a-z])tea(?=[^a-z]|$)/;
function weightOfPieceOrPack(n: string, size: RegExpMatchArray, grams: number): boolean {
  const count = n.match(COUNT_RE);
  if (!count || DOSE_PACK_RE.test(n)) return false;
  const pieces = parseInt(count[1], 10);
  if (pieces < 2) return false;
  return grams < 100 || ((size.index ?? 0) < (count.index ?? 0) && pieces <= 4 && grams <= 250);
}

/**
 * What an offer or a product says when the name and the store's own price per
 * kilo contradict each other: the price is for the pack, and no price per kilo,
 * litre or piece can be backed up (lib/offer-unit packFromStorePrice).
 */
export const UNCLEAR_PACK_NOTE = 'Η συσκευασία';
const UNCLEAR_PACK_RE = /(?:^|\s)η συσκευασια$/;

export function unitPrice(name: string | null | undefined, price: number | null | undefined): UnitPrice | null {
  if (!name || !price || !Number.isFinite(price) || price <= 0) return null;
  const n = foldSizes(name).replace(RANGE_RE, ' ').trim();
  // The product list of the app joins the name and the product's own unit text.
  if (UNCLEAR_PACK_RE.test(n)) return null;

  // Sold by the kilo (deli counters): the price already answers the question.
  if (PER_KILO_RE.test(n)) return { per: 'κιλό', value: round2(price) };

  // «16 ρολά … 1.968kg»: per roll is what people compare (persona test 2026-12-02).
  const rolls = n.match(ROLLS_RE);
  if (rolls) {
    const r = parseInt(rolls[1], 10);
    if (r >= 2 && r <= 200) return { per: 'ρολό', value: round2(price / r) };
  }
  // Toilet / kitchen paper counted in «τεμ.» («SOFTEX … Χαρτί Υγείας 3 Φύλλων
  // 8τεμ 624g») is rolls too — it sorted per kilo (persona test round 4).
  // Not wet toilet paper («Zewa Υγρό Χαρτί Υγείας 42τεμ»): 42 wipes, not 42
  // rolls — it came first in a per-roll sort (round 6).
  if (/χαρτι\s+(υγει|κουζιν)|χαρτοπετσετα\s+ρολ|ρολο\s+κουζιν/.test(n) && !/υγρ|moist|wet/.test(n)) {
    const pack = parsePack(name);
    if (pack && pack.via !== 'gift' && pack.units >= 2 && pack.units <= 64) return { per: 'ρολό', value: round2(price / pack.units) };
    // My Market counts rolls as «8άρι», «18άρι» («Kleenex Capitonne Χαρτί
    // Υγείας 18άρι 1,268kg»): those showed and sorted per kilo while the rest
    // were per roll (persona round 8, Γιώργος).
    const ari = n.match(/(\d{1,2})\s*αρι(?=[^α-ωa-z]|$)/);
    const counted = ari ? parseInt(ari[1], 10) : 0;
    if (counted >= 2 && counted <= 64) return { per: 'ρολό', value: round2(price / counted) };
  }

  // Detergent doses win over volume.
  const doses = n.match(DOSES_RE);
  if (doses) {
    const d = parseInt(doses[1], 10);
    // Capsules are pieces, as the stores that write «21 κάψουλες» are priced.
    if (d >= 2 && d <= 200) return { per: /καψουλ|caps|pods/.test(n) ? 'τεμ.' : 'μεζούρα', value: round2(price / d) };
  }

  // Net weight/volume: count×size, multiplied again by a gift multibuy when
  // the size describes ONE piece ("(9+3 Δώρο) 500ml" = 12×500ml). Not for
  // nappies or containers, whose kg / ml are no contents (NAPPY_RE, CAPACITY_RE).
  const noContent = NAPPY_RE.test(n) || (CAPACITY_RE.test(n) && !GIFT_GLASS_RE.test(n));
  const multi = noContent ? null : n.match(MULTI_SIZE_RE);
  const plus = n.match(PLUS_SIZE_RE);
  let qty: number | null = null;
  let per: 'κιλό' | 'λίτρο' | null = null;
  const plusQty = plus && !noContent ? sumPlus(plus) : null;
  if (plusQty) {
    qty = plusQty.qty; per = plusQty.per;
  } else if (multi) {
    const count = parseInt(multi[1], 10) + plusGift(n);
    const base = toBase(num(multi[2], multi[3]), multi[3]);
    if (count >= 1 && count <= 99) { qty = count * base.qty; per = base.per; }
  } else if (!noContent) {
    const size = n.match(SIZE_RE);
    if (size) {
      const base = toBase(num(size[1], size[2]), size[2]);
      qty = base.qty; per = base.per;
      const pack = parsePack(name);
      if (pack && pack.via === 'gift') qty *= pack.units;
      // «330ml (6τεμ)»: for drinks a volume and a piece count = volume per piece.
      // Weights with a count are usually the total («Ferrero 24τεμ 300g»).
      else if (pack && pack.via === 'count' && base.per === 'λίτρο') qty *= pack.units;
      else if (pack && pack.via === 'count' && weightOfPieceOrPack(n, size, qty)) qty = null;
    }
  }
  if (qty && per && qty >= 20 && qty <= 50_000) {
    const value = (price / qty) * 1000;
    if (value >= 0.05 && value <= 1000) return { per, value: round2(value) };
  }

  // Last resort: piece count alone (diapers, cups) → €/τεμ.
  const mc = n.match(MULTI_COUNT_RE);
  const total = mc ? parseInt(mc[1], 10) * parseInt(mc[2], 10) : 0;
  if (total >= 2 && total <= 2000) return perPieces(price, total);
  const pack = parsePack(name);
  if (pack) return perPieces(price, pack.units);

  return null;
}

// «0,01 €/τεμ.» compares nothing (a wipe, a napkin): under 0,10 € a piece the
// price is given per 100 pieces, as shelf labels do — «1,33 €/100 τεμ.».
function perPieces(price: number, units: number): UnitPrice {
  const each = price / units;
  return each < 0.1 ? { per: '100 τεμ.', value: round2(each * 100) } : { per: 'τεμ.', value: round2(each) };
}

// The price of ONE piece when the shelf price buys several: «(9+3 Δώρο) 330ml»
// = 12 cans, «6x1,5lt», «4x100g». Owner 2026-12-03: the store's own price stays
// the big number; per piece goes under it in small letters, beside €/λίτρο.
// Only beside a €/κιλό or €/λίτρο line — a €/τεμ. or €/ρολό line already says
// it, and for detergents the per-wash price is the one to compare.
export type PiecePrice = { units: number; value: number };

export function piecePrice(
  name: string | null | undefined,
  price: number | null | undefined,
  unit: UnitPrice | null | undefined,
): PiecePrice | null {
  if (!name || !price || !Number.isFinite(price) || price <= 0) return null;
  if (!unit || (unit.per !== 'κιλό' && unit.per !== 'λίτρο')) return null;
  const pack = parsePack(name);
  if (!pack) return null;
  const value = round2(price / pack.units);
  // «0,01 €/τεμ.» for a tissue or a napkin tells nobody anything.
  return value >= 0.05 ? { units: pack.units, value } : null;
}

// The net quantity a name states, in grams or millilitres: «1kg» → 1000 g,
// «3x200g» → 600 g, «(5+1 Δώρο) 330ml» → 1980 ml. null when the name states
// none. Same reading as unitPrice above.
export function netQuantity(name: string | null | undefined): { qty: number; per: 'κιλό' | 'λίτρο' } | null {
  if (!name) return null;
  const n = foldSizes(name).replace(RANGE_RE, ' ');
  const plus = n.match(PLUS_SIZE_RE);
  const plusQty = plus ? sumPlus(plus) : null;
  if (plusQty) return plusQty;
  const multi = n.match(MULTI_SIZE_RE);
  if (multi) {
    const count = parseInt(multi[1], 10) + plusGift(n);
    const base = toBase(num(multi[2], multi[3]), multi[3]);
    return count >= 1 && count <= 99 ? { qty: count * base.qty, per: base.per } : null;
  }
  const size = n.match(SIZE_RE);
  if (!size) return null;
  const base = toBase(num(size[1], size[2]), size[2]);
  const pack = parsePack(name);
  const times = pack && (pack.via === 'gift' || (pack.via === 'count' && base.per === 'λίτρο')) ? pack.units : 1;
  return { qty: base.qty * times, per: base.per };
}

// Two names for «the same item» must state the same net quantity (within 10 %)
// when both state one. A Σκλαβενίτης ΦΑΓΕ Total 2% 1kg had been filed with the
// 500g tubs of three other stores and was shown beside their 2,97 € prices
// (persona test round 2, 2026-12-02). Unknown on either side: no opinion.
export function sameNetSize(a: string | null | undefined, b: string | null | undefined): boolean {
  const qa = netQuantity(a);
  const qb = netQuantity(b);
  if (!qa || !qb || qa.per !== qb.per) return true;
  // Every way each name can be read (mapping audit 12-06): «80g x 3» = 240 g,
  // «4τεμ 23,5gr» may be 23,5 g or 4 × 23,5 g. Different only if NO reading of
  // one matches a reading of the other.
  const ra = sizeReadings(a as string, qa.qty);
  const rb = sizeReadings(b as string, qb.qty);
  return ra.some((x) => rb.some((y) => Math.abs(x - y) <= 0.1 * Math.max(x, y)));
}

// «80g x 3», «500gr x4τμχ», «10 Τεμάχια x 10gr»: size first, count after.
const SIZE_X_COUNT_RE = /(\d+(?:[.,]\d+)?)\s*(ml|lt|l|gr|g|γρ|kg)\.?\s*[x×*χ]\s*(\d{1,2})(?![\d.,])/;
function sizeReadings(name: string, qty: number): number[] {
  const out = [qty];
  const n = foldSizes(name);
  const rev = n.match(SIZE_X_COUNT_RE);
  if (rev) {
    const one = toBase(num(rev[1], rev[2]), rev[2]).qty;
    const k = parseInt(rev[3], 10);
    if (k >= 2 && k <= 99) out.push(one * k);
  }
  const pack = parsePack(name);
  // Only a piece COUNT («4τεμ 23,5gr») is ambiguous; «6x400γρ» is already 2400 g.
  if (pack && pack.via === 'count' && pack.units >= 2) { out.push(qty * pack.units); out.push(qty / pack.units); }
  return out;
}

// ===== Wrong-size link guard =====
// An offer linked to a canonical Product of a DIFFERENT pack size (Parodontax
// 500ml → 560ml, TOTAL 1kg → 3x200g) puts the wrong price on that product.
// sizeConflict says so only when BOTH sides state a confident size of the same
// kind and NO reasonable reading matches (sameNetSize: 10 %, «80g x 3»,
// «4τεμ 23,5gr»). Everything doubtful is NOT a conflict: a false alarm unlinks
// a good offer, a miss merely leaves today's behaviour.
//
// Exemptions (reason prefix «exempt:»):
//  - approximate: «~800 γρ», «περίπου», «ανά κιλό», «/kg» — sold by weight, the
//    pack size is nominal.
//  - nappies: the kg on the label is the BABY's weight, not the pack.
//  - drained: canned fish / pulses / mushrooms / olives… state net weight at
//    one store and drained weight at another (same can: 160 g vs 104 g, 2x160
//    vs 2x112). Drained/net is typically 0.55–0.9, so a smaller:larger ratio in
//    that band is accepted — but only with the same piece multiplier, so
//    2x160 against 160 stays a conflict.
//  - a size is only believed when sane: 5 g/ml … 30 kg/l. «[1 ml]», «2g» (a
//    cut-off name), «4x28kg» / «700lt» (typos for γρ / ml) are junk, not sizes.
//    unitInfo also must not be a unit PRICE («2.13€/κιλ»).
const APPROX_RE = /~|περιπου|\/\s*(?:kg|κιλο)/;
export const DRAINED_RE = /τονο|σαρδελ|σκουμπρ|αντζουγ|κονσερβ|καλαμποκ|μανιταρ|οσπρ|ρεβιθ|φασολ|αρακ|ντολμ|(?:^|[^α-ω])ελι(?:ες|ων)(?=[^α-ω]|$)/;
// «6ΑΔΑ», «2 Pack», «(6TEM)»: the piece count some stores write after the size
// of ONE piece.
const ADA_RE = /(\d{1,2})\s*(?:αδ(?:α|ες|ας)|pack|tem)(?=[^α-ωa-z]|$)/;
const SANE = (v: number) => v >= 5 && v <= 30000;
const UNIT_WORD_RE = /^(?:καθε\s+)?(?:κιλο|λιτρο|τεμαχιο|μεζουρα|μετρο|συσκευ\S*|συσκ\.?|τεμ\.?)$/;
const UNIT_PRICE_RE = /€|\d\s*\/\s*(?:κιλ|λιτ|kg|l)/i;

/**
 * The size a product record states («650 g»), for showing. Null when the
 * stored text is a store's price per kilo («13.25€/κιλ»): it was copied once
 * and never follows the price, and on 2026-12-22 one in three matched no
 * price of the last 30 days. Null too for a bare unit word («Κιλό», «Κάθε
 * συσκευασία», ~5,000 products): it is what a store counts in, not a size.
 */
export function storedSize(unitInfo: string | null | undefined): string | null {
  const t = (unitInfo ?? '').trim();
  if (UNIT_WORD_RE.test(foldSizes(t))) return null;
  return t && t !== '-' && t !== '—' && !/€|eur/i.test(t) && !UNIT_PRICE_RE.test(t) ? t : null;
}

type Reading = { per: 'κιλό' | 'λίτρο'; vals: number[]; mult: number };
function readingsOf(text: string | null | undefined): Reading | null {
  const q = netQuantity(text);
  if (!q || !text) return null;
  const vals = sizeReadings(text, q.qty);
  const ada = foldSizes(text).match(ADA_RE);
  const k = ada ? parseInt(ada[1], 10) : 0;
  if (k >= 2 && k <= 48) vals.push(q.qty * k);
  return { per: q.per, vals, mult: parsePack(text)?.units ?? (k >= 2 ? k : 1) };
}

export function sizeConflict(
  offerName: string | null | undefined,
  product: { name: string; unitInfo?: string | null },
): { conflict: boolean; reason: string } {
  const ok = (reason: string) => ({ conflict: false, reason });
  const o = readingsOf(offerName);
  if (!o) return ok('ok: offer states no size');
  if (!SANE(o.vals[0])) return ok('ok: offer size implausible');
  const info = product.unitInfo && !UNIT_PRICE_RE.test(product.unitInfo) ? product.unitInfo : null;
  const cands = [readingsOf(product.name), readingsOf(info)]
    .filter((c): c is Reading => !!c && c.per === o.per && SANE(c.vals[0]));
  if (!cands.length) return ok('ok: product states no comparable size');
  if (cands.some((c) => o.vals.some((x) => c.vals.some((y) => Math.abs(x - y) <= 0.1 * Math.max(x, y))))) {
    return ok('ok: same size');
  }
  const text = foldSizes(`${offerName} ${product.name}`);
  if (APPROX_RE.test(text) || PER_KILO_RE.test(text)) return ok('exempt: approximate weight');
  if (NAPPY_RE.test(text)) return ok('exempt: nappies');
  const drained = DRAINED_RE.test(text) && cands.some((c) => c.mult === o.mult && o.vals.some((x) => c.vals.some((y) => {
    const r = Math.min(x, y) / Math.max(x, y);
    return r >= 0.55 && r <= 0.9;
  })));
  if (drained) return ok('exempt: drained weight');
  const unit = o.per === 'κιλό' ? 'g' : 'ml';
  return { conflict: true, reason: `size ${Math.round(o.vals[0])}${unit} vs ${Math.round(cands[0].vals[0])}${unit}` };
}

// What a pipeline does with a size conflict on a candidate link. A GTIN is
// proof (the owner reviews the odd one), so it is only logged; a link that rests
// on a name match («cache», catalog SKU) is refused.
export type LinkSizeAction = 'allow' | 'log' | 'refuse';
export function sizeLinkAction(provenByBarcode: boolean, conflict: boolean): LinkSizeAction {
  if (!conflict) return 'allow';
  return provenByBarcode ? 'log' : 'refuse';
}

// «1kg + 250g» → 1250 g; null when the two parts are not the same kind.
function sumPlus(m: RegExpMatchArray): { qty: number; per: 'κιλό' | 'λίτρο' } | null {
  const a = toBase(num(m[1], m[2]), m[2]);
  const b = toBase(num(m[3], m[4]), m[4]);
  return a.per === b.per ? { qty: a.qty + b.qty, per: a.per } : null;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

// ===== Title / size split for cards =====
// A 2-line title clamp routinely ate the pack size («… Οικογενειακό Γάλα 1,5…»),
// and the size is what a shopper compares. Peel a TRAILING size token off the
// name so the card can print it on its own line. Conservative: only a token
// at the very end splits (never mid-name, never a diaper weight range like
// «Νο4 (9-14kg)» — the lookbehind refuses a token glued to a range dash).
//
// Ice cream is sold by weight AND volume («3*80ΓΡ/110ML»): the pair is one
// size. Peeling only the last half left the title ending in «3*80ΓΡ/» with
// «110ML» printed under it (seen on the product page, 2026-11-15).
const ONE_SIZE = String.raw`(?:\d{1,3}\s*[x*×χ]\s*)?\d+(?:[.,]\d+)?\s*(?:ml|lt|l|gr|g|γρ|kg|κιλ)\.?`;
const TRAILING_SIZE_RE = new RegExp(
  String.raw`(?<![\d\-–])\s*\(?\s*((?:${ONE_SIZE}\s*\/\s*)?${ONE_SIZE})\s*\)?\s*[.,]?\s*$`,
  'i',
);

export type NameParts = { title: string; size: string | null };

// The size as a card or a comparison row prints it, one way for every store:
// «3Χ200ΓΡ» (Γαλαξίας), «3x200gr» and «3*200g» all read «3×200g», «1.5LT»
// reads «1,5lt» (persona round 6: Ελένη could not tell the rows were the same
// pack). DISPLAY ONLY — parse the store's own text, never this. A dot with
// three digits after it is a thousands dot («1.480ml») and stays.
export function prettySize(size: string | null | undefined): string | null {
  if (!size) return null;
  return size
    .replace(/(\d)\s*[xχ*×]\s*(?=\d)/giu, '$1×')
    .replace(/(\d)\.(\d{1,2})(?!\d)/g, '$1,$2')
    .replace(/(\d)\s*(?:γραμμ[α-ω]*|γρ|grs?|g)\.?(?![a-zα-ω])/giu, '$1g')
    .replace(/(\d)\s*(?:κιλ[α-ω]*|[kκ]gr?)\.?(?![a-zα-ω])/giu, '$1kg')
    .replace(/(\d)\s*(?:ml|μλ)\.?(?![a-zα-ω])/giu, '$1ml')
    .replace(/(\d)\s*(?:λιτ[α-ω]*|lt|l)\.?(?![a-zα-ω])/giu, '$1lt')
    .replace(/(\d)\s*(?:τεμ[α-ω]*|τμχ)\.?(?![a-zα-ω])/giu, '$1τεμ.');
}

export function splitNameAndSize(name: string | null | undefined): NameParts {
  if (!name) return { title: name ?? '', size: null };
  const m = name.match(TRAILING_SIZE_RE);
  if (!m || m.index === undefined) return { title: name, size: null };
  const title = name.slice(0, m.index).replace(/[\s,.\-–(]+$/, '').trim();
  // «Γάλα 1lt» — a one-word title is worse than the clamp; keep it whole.
  if (title.split(/\s+/).filter(Boolean).length < 2) return { title: name, size: null };
  const size = m[1].replace(/\s+/g, '').replace(/\.$/, '');
  return { title, size };
}
