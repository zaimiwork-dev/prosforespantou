// Pack counts in store names that say something the shelf price does not.
//
// Γαλαξίας names some single items with the wholesale case count: «HELLMANN'S
// ΚΕΤΣΑΠ 12X550 ΓΡ» at 4,14 € is ONE 550 g bottle, «DOVE … 150MLX6T» at 3,58 €
// one spray. Read as written, the card said 0,47 €/κιλό and 0,06 € per piece, and
// «12X550» never looked the same size as the other stores' 550 g, so those items
// got no comparison (12-03).
//
// Bazaar writes real packs the other way round: «7Up 330mlx6», «Misko 500gr
// x2τμχ». Read as one can and one bag, they matched no other store and their
// price per litre came out six times too high or not at all (12-24).
//
// The name alone cannot tell: «ΖΑΓΟΡΙ ΝΕΡΟ 12x500ml» (2,25 €) IS a 12-pack and
// «PASSATA ΓΚΡΕΚΑ 12x500gr» (0,87 €) is one carton. The shop's own shelf figure
// can (€ per κιλό/λίτρο: Magento's cost_per_unit, Bazaar's «2,57€/Λίτρο»): 4,14 €
// at 7,53 €/κιλό = 550 g, one bottle; 2,25 € at 0,375 €/λίτρο = 6 l, twelve
// bottles. So the count is dropped only when that figure says ONE piece of a 6+
// «pack», and a size written first is turned round only when it says the pack.
// Without the figure such a name is left alone.
//
// For 2 to 5 pieces that figure is no proof: it calls «RIO mare Τόνος 2x160g» one
// tin. What the other stores call the SAME BARCODE is («elsewhere»): Γαλαξίας'
// «VANISH Gel 3x750ml» is everyone's one bottle of 750 ml (2026-12-24: shown at a
// third of its real price per litre). Of its 400 small packs 390 are real.
//
// Pure + strip-safe (imported by the .mjs adapters).
import { netQuantity, sameTin } from './pack-info.ts';
import { packCount, statedPieces } from './packaging.ts';

const MIN_CASE = 6;
const UNIT = String.raw`γρ\.?|γ|gr\.?|g|ml|λτ|λ|lt|l|kg`;
const COUNT_FIRST = new RegExp(String.raw`(?<!\d[.,]?)(\d{1,2})\s*[xχ×*]\s*(\d+(?:[.,]\d+)?)(\s*)(${UNIT})(?=[^a-zα-ω]|$)`, 'i');
// Not the half of «1/2KG.x10», nor a second size («125ML/75ΓΡΧ24»).
const SIZE_FIRST = new RegExp(String.raw`(?<![\d.,/])(\d+(?:[.,]\d+)?)(\s*)(${UNIT})\s*[xχ×*]\s*(\d{1,3})(?:\s*(?:τμχ|τεμ[α-ωά-ώ]*|temaxia|τ|t)(?![a-zα-ωά-ώ])\.?)?(?![\d.,]*[\da-zα-ω])`, 'i');

// «KINDER PINGUI Τ.4x9τεμ.» is 4 cakes, 9 packs to the carton.
const TRAY = /(?<![a-zα-ωά-ώ])[tτ]\.\s?(\d{1,2})\s?[xχ×*]\s?\d{1,2}(?=\s?τεμ)/i;
// «DETTOL Πανάκια 6x30 τεμάχια», «TENA Pants 2x24pcs»: packs in the carton × pieces in the pack.
const PACKS_OF_PIECES = /(?<![\d.,a-zα-ω])(\d{1,2})\s?[xχ×*]\s?(?=(\d{1,3})\s?(?:τεμ|τμχ|pcs))/i;
// Three stars, not three bottles; and rolls are counted one by one.
const NO_CASE = /brandy|metaxa|μεταξα|μπραντ|κονιακ|ρολο|χαρτι/;

const near = (a: number, b: number, within: number): boolean => Math.abs(Math.log(a / b)) <= within;

// ===== Names cut off in the middle of the size (Γαλαξίας) =====
// Its shop keeps 40 letters: «ΤΖΑΜΙΩΝ CRYSTAL ICE ΑΝΤ/ΚΟ 750», «ΑΝΤΛΙΑ 250Μ», «ΜΠΑΡΕΣ
// FEELGOOD 6Χ23», and writes pieces without a word: «ΧΑΡ/ΛΑ 18x90 3-PLY», 90 tissues,
// 18 boxes to the carton (2026-12-24: 100 names, 45 of them offers, showed no price
// per litre and were compared with nobody). The number stays the store's own; only
// its unit is written, and only when the shop's €/κιλό, €/λίτρο, €/τεμάχιο or another
// store's name of the same barcode states exactly that quantity.
const LAST_NUMBER = /(?<!\d[.,/\-–]?)((?:(\d{1,2})\s?[xχ×*]\s?)?(\d{1,4}(?:[.,]\d{1,2})?))\s?([mμgγpρkκlλ]?)\.?$/i;
// «8x128gXM», «99.4g GR»: Nestlé's word for the country.
const MARKET_CODE = /(\d\s?g)\s?(?:XM|XI|GR)$/;
// «18x90», «12x(2x8)DUO», «180*4*40», «7X8,3Φ», «12Χ80Φ»; no weight, no centimetres.
const TIMES = String.raw`\s?[xχ×*]\s?`;
const FACTORS = new RegExp(
  String.raw`(?<!\d[.,]?|[a-zα-ω])(\d{1,3})${TIMES}(?:\((\d{1,3})${TIMES}(\d{1,3})\)|(\d{1,3})(?:${TIMES}(\d{1,3}))?)` +
    String.raw`(?:[RΦΔ](?![a-zα-ω]))?(?!\d|[.,]\d(?!\s?(?:Φ|PLY))|\s?(?:ml|lt|l|gr?|γρ?|kg|cm|εκ|mm|m)(?![a-zα-ω]))`,
  'i',
);

type Quantity = { qty: number; per: 'κιλό' | 'λίτρο' };
const LETTERS: Record<string, string> = { m: 'ML', μ: 'ML', g: 'ΓΡ', γ: 'ΓΡ', p: 'ΓΡ', ρ: 'ΓΡ', k: 'KG', κ: 'KG', l: 'LT', λ: 'LT' };

function withUnit(name: string, bought: Quantity | null, others: readonly Quantity[]): string {
  const m = name.match(LAST_NUMBER);
  if (!m || m.index === undefined || netQuantity(name)) return name;
  const [, written, packs, number, letter] = m;
  const before = name.slice(0, m.index);
  // «SPF50», «CV300»: the shop's own figure is no reason to call that a size.
  if (/spf$/i.test(before)) return name;
  const last = parseFloat(number.replace(',', '.'));
  const exact = (q: Quantity, v: number) => near(q.qty, v, 0.015) || (packs !== undefined && near(q.qty, v * parseInt(packs, 10), 0.015));
  for (const q of [...(bought && !/[a-zα-ω]$/i.test(before) ? [bought] : []), ...others]) {
    const unit = exact(q, last) ? (q.per === 'κιλό' ? 'ΓΡ' : 'ML') : last <= 30 && exact(q, last * 1000) ? (q.per === 'κιλό' ? 'KG' : 'LT') : null;
    if (unit && (!letter || LETTERS[letter.toLowerCase()] === unit)) return `${before}${written}${unit}`;
  }
  return name;
}

function withPieces(name: string, pieces: number): string {
  if (statedPieces(name) !== null) return name;
  const m = name.match(FACTORS);
  if (m && m.index !== undefined) {
    const factors = m.slice(1).filter((f) => f !== undefined);
    for (let i = factors.length - 1; i >= 0; i--) {
      const kept = factors.slice(i);
      if (kept.reduce((all, f) => all * parseInt(f, 10), 1) !== pieces) continue;
      return `${name.slice(0, m.index)}${kept.filter((f) => f !== '1').join('x')}ΤΕΜ.${name.slice(m.index + m[0].length)}`;
    }
  }
  const last = name.match(LAST_NUMBER);
  return last && !last[2] && !last[4] && parseFloat(last[3]) === pieces && /\s$/.test(name.slice(0, last.index)) ? `${name}ΤΕΜ.` : name;
}

/** What the shop says its price buys («price / perUnit», in the unit it names), beside the name. */
export type ShelfFacts = { price?: number | null; perUnit?: number | null; measure?: string | null; elsewhere?: readonly string[] };

/** The store's name with the unit its own system cut off, or never wrote. */
export function wholeName(name: string, { price, perUnit, measure, elsewhere = [] }: ShelfFacts): string {
  const whole = name.replace(MARKET_CODE, '$1');
  if (/μέτρο/i.test(measure ?? '')) return whole; // dental floss «50m»
  const amount = price && perUnit && price > 0 && perUnit > 0 ? price / perUnit : null;
  const per = /κιλό/i.test(measure ?? '') ? 'κιλό' : /λίτρο/i.test(measure ?? '') ? 'λίτρο' : null;
  const theirs = elsewhere.map((n) => shelfPack(n, null, null));
  const sized = withUnit(whole, amount && per ? { qty: amount * 1000, per } : null, theirs.map((n) => netQuantity(n)).filter((q) => q !== null));
  const counts = new Set(theirs.map((n) => statedPieces(n)).filter((n) => n !== null));
  const own = amount && /τεμάχιο/i.test(measure ?? '') && near(amount, Math.round(amount), 0.01) ? Math.round(amount) : 0;
  const pieces = counts.size === 1 ? [...counts][0] : counts.size ? 0 : own;
  return pieces >= 2 && pieces <= 500 ? withPieces(sized, pieces) : sized;
}

// ===== A size that two others contradict =====
// «Choco Bloom 35gr Οικογενειακή Συσκευασία» at 4,24 € and 20,19 €/κιλό is six of them,
// «NESCAFÉ … 8x18,5g» is 8x17g by now, and «LIBRESSE P/L NORMAL» holds 32. The shop's
// own figure and an exact multiple, or another store's name of the same barcode, are
// two against one (2026-12-25: the cookies showed 94,86 €/κιλό). A figure equal to the
// price is the shop's blank.
const SIZES = new RegExp(String.raw`\(?(?<!\d[.,]?)(?:\d{1,2}\s*[xχ×*]\s*)?\d+(?:[.,]\d+)?\s*(?:${UNIT})(?![a-zα-ω])\)?(?:\s*[xχ×*]\s*\d{1,2}(?!\d))?`, 'gi');
const COUNT = /(?<![\d.,xχ×*]\s?)([a-zα-ω]?)(\d{1,3})(?=\s?(?:τεμ|τμχ))/i;

/** The name with the size or count that the price really buys. */
export function trueSize(name: string, { price, perUnit, measure, elsewhere = [] }: ShelfFacts): string {
  if (!price || !perUnit || price <= 0 || perUnit <= 0 || near(price, perUnit, 0.0005)) return name;
  const theirs = elsewhere.map((n) => shelfPack(n, null, null));
  if (/τεμάχιο/i.test(measure ?? '')) {
    const all = Math.round(price / perUnit);
    const pieces = statedPieces(name);
    if (all < 2 || pieces === all || !near(price / perUnit, all, 0.01) || !theirs.some((n) => statedPieces(n) === all)) return name;
    if (pieces === null) return new RegExp(String.raw`(?<!\d)${all}(?!\d)`).test(name) ? name : `${name} ${all}ΤΕΜ.`;
    return all % pieces === 0 ? name.replace(COUNT, (_, glued, one) => `${glued}${glued && ' '}${all / pieces}x${one}`) : name;
  }
  const own = netQuantity(name);
  const sizes = [...name.matchAll(SIZES)];
  const bought = (price / perUnit) * 1000;
  if (!own || sizes.length !== 1 || !new RegExp(own.per, 'i').test(measure ?? '') || near(bought, own.qty, 0.03)) return name;
  const after = name.slice(sizes[0].index + sizes[0][0].length);
  const put = (size: string) => `${name.slice(0, sizes[0].index)}${size}${/^[\da-zα-ω]/i.test(after) ? ' ' : ''}${after}`;
  const times = Math.round(bought / own.qty);
  if (times >= 2 && times <= 24 && near(bought, times * own.qty, 0.01) && statedPieces(name) === null && packCount(name) === 1) return put(`${times}x${sizes[0][0]}`);
  for (const other of theirs) {
    const size = [...other.matchAll(SIZES)].map((m) => m[0]).find((s) => { const q = netQuantity(s); return q?.per === own.per && near(q.qty, bought, 0.015); });
    if (size) return sameTin(name, other) ? name : put(size); // tuna: 160 g with its water
  }
  return name;
}

/** Do the other stores sell this barcode as the whole pack, or as one piece of it? */
function soldElsewhereAs(names: readonly string[], pieces: number, one: number): 'pack' | 'one' | null {
  let single = false;
  for (const theirs of names) {
    const name = shelfPack(theirs, null, null);
    const qty = netQuantity(name)?.qty;
    if (qty && near(qty, pieces * one, 0.12)) return 'pack';
    // «28gr 4τεμ» is four; «2x36g» is 72 g in all, what Γαλαξίας calls «2x72g».
    if (statedPieces(name) === pieces || (!qty && packCount(name) === pieces)) return 'pack';
    if (qty && near(qty, one, 0.12)) single = true;
  }
  return single ? 'one' : null;
}

/**
 * The store's name with only the pieces the shelf price buys. `elsewhere`: what
 * the other stores call the same barcode; [] when we looked and nobody sells it,
 * undefined when nobody looked.
 */
export function shelfPack(name: string, price: number | null | undefined, perUnit: number | null | undefined, elsewhere?: readonly string[]): string {
  if (TRAY.test(name)) return name.replace(TRAY, '$1');
  const packs = name.match(PACKS_OF_PIECES);
  if (packs) {
    const each = parseInt(packs[2], 10);
    const all = each * parseInt(packs[1], 10);
    const counts = (elsewhere ?? []).map((n) => statedPieces(n));
    const one = counts.includes(each) || (price && perUnit ? near(price / perUnit, each, 0.02) : false);
    return one && !counts.includes(all) ? name.replace(PACKS_OF_PIECES, '') : name;
  }
  const usual = name.match(COUNT_FIRST);
  const m = usual ?? name.match(SIZE_FIRST);
  if (!m || m.index === undefined) return name;
  const [, first, second, third, fourth] = m;
  const [count, size, gap, unit] = usual ? [first, second, third, fourth] : [fourth, first, second, third];
  const pieces = parseInt(count, 10);
  const one = parseFloat(size.replace(',', '.')) * (/^(?:kg|lt|l|λτ|λ)$/i.test(unit) ? 1000 : 1); // g or ml
  if (!(one > 0) || pieces < 2) return name;
  // What the shop says the price buys, against the two readings of the name.
  // By ratio: the shop's figure for ice cream is per KILO while the name says
  // ml («LACTA Ξυλάκι 20x90ml», 3,50 € at 53,44 €/κιλό = 65 g ≈ one 90 ml stick).
  const bought = price && perUnit && price > 0 && perUnit > 0 ? (price / perUnit) * 1000 : null;
  const off = (quantity: number) => (bought ? Math.abs(Math.log(bought / quantity)) : Infinity);
  const NEAR = Math.log(1.6);
  const before = name.slice(0, m.index), after = name.slice(m.index + m[0].length);
  const single = `${before}${size}${gap}${unit}${after}`;
  if (pieces >= MIN_CASE && off(one) <= NEAR && off(one) < off(pieces * one)) return single;
  if (usual && elsewhere && !NO_CASE.test(name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) {
    const sold = soldElsewhereAs(elsewhere, pieces, one);
    if (sold === 'one') return single;
    // Nobody else to ask: the shop's figure for a small pack, when it says one piece
    // to the gram; without a figure, a «pack» no shop could sell (12 x 250 g of wafers, 1,24 €).
    if (!sold && pieces < MIN_CASE && off(one) <= 0.02) return single;
    if (!sold && pieces >= MIN_CASE && !bought && price && /^[γg]/i.test(unit) && price / (pieces * one) < 0.001) return single;
  }
  if (usual || (pieces >= MIN_CASE && off(pieces * one) > NEAR)) return name;
  // «Γεμιστά Σοκολάτας (200gx3)x12», 600 g for the price: the 12 is the carton again.
  return `${before}${pieces}x${size}${unit}${off(pieces * one) <= NEAR ? after.replace(/^\)\s*[xχ×*]\s*\d{1,2}$/i, ')') : after}`;
}
