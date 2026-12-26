// What a price of Γαλαξίας is for, and whether it is a price at all.
//
// Loose food (meat, cheese from the counter, fruit, sweets by weight) carries the
// shop's scale code: a 2, six digits of its own, six zeros where the label prints the
// weight. Its promotions call these prices «ΤΟ ΚΙΛΟ», its page shows no unit: some 60
// offers stood in the app without one, and «ΚΟΛΙΟΣ ΑΣΠΡΟ ΔΟΧΕΙΟ 15KG» at 6,30 € the
// kilo said 0,42 €/κιλό (2026-12-25). Pure; the offers and the catalogue both use it.
import { nameByKilo, PER_KILO_NOTE } from '../../lib/offer-unit.ts';
import { netQuantity } from '../../lib/pack-info.ts';

const SCALE_CODE = /^2\d{6}0{6}$/;
const fold = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const regularOf = (p) => Number(p.price_range?.minimum_price?.regular_price?.value) || null;

// Under a scale code too, but sold by the piece («Μαρούλια Τεμ», «ΓΛΥΚΑ ΜΕΡΙΔΑ»), or
// nothing says which: a pineapple, a net of oranges, a chicken off the spit.
const NOT_SURE = /τεμ|τυποπ|τυπ\/|μεριδ|παστα |ατομικ|κουβασ|διχτυ|σουβλασ|(?<![α-ω])ανανα|baby/;
// «ΠΑΤΑΤΟΠΙΤΑ 200γρ» at 1,49 € is one pie; «ΦΙΛΕΤΟ … ΦΕΤΕΣ 160g» at 15,90 € is no 160 g.
const DEAREST_PIECE = 25; // €/κιλό

/** «Το κιλό» when the shop sells the item by weight, else null: nothing is said. */
export function unitOf(p) {
  const name = String(p.name ?? '');
  const price = realPrice(p);
  if (!SCALE_CODE.test(String(p.sku)) || !price) return null;
  if (nameByKilo(name) !== null) return PER_KILO_NOTE;
  // A figure of the shop's own belongs to a piece with a weight («ΤΥΡΟΠΙΤΑ 160γρ»);
  // 2.380 €/κιλό on an Emmental of 11,40 € is a slip.
  if ((p.cost_per_unit > 0 && p.cost_per_unit < 1000) || NOT_SURE.test(fold(name))) return null;
  const size = netQuantity(name);
  return size && size.qty < 1000 && (price / size.qty) * 1000 < DEAREST_PIECE ? null : PER_KILO_NOTE;
}

// An item of the scale without a price stands at 1 € + 13 % ΦΠΑ: rib-eye, pork and
// apples alike at 1,13 € (17 items, 2026-12-25).
const NO_PRICE_YET = 1.13;

/** The shop's regular price, or null where it has not set one. */
export const realPrice = (p) => {
  const price = regularOf(p);
  return price === NO_PRICE_YET && SCALE_CODE.test(String(p.sku)) ? null : price;
};
