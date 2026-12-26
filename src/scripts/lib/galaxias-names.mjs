// The names of Γαλαξίας' items as they stand on the shelf: without the wholesale
// carton («KNORR NOODLES 11x70ΓΡ» is one bag), and with the unit that its system
// cut off («CRYSTAL ICE ΑΝΤ/ΚΟ 750» is 750 ml). Decided by the shop's own €/κιλό
// (cost_per_unit) and by what the other stores call the same barcode (its item
// code IS the barcode): see lib/chain-names. Used by the offers and by the
// catalogue, so both agree.
import { shelfPack, trueSize, wholeName } from '../../lib/chain-names.ts';
import { productIdsByBarcode } from '../../lib/barcode-products.ts';
import { netQuantity } from '../../lib/pack-info.ts';
import { statedPieces } from '../../lib/packaging.ts';

const COUNTED = /\d\s*[xχ×*]\s*\d/i;
// Ends in a bare number, or in one with a single letter behind it («750», «250Μ»).
const CUT_OFF = /\d\s?[mμgγpρkκlλ]?\.?$/i;
const clean = (name) => String(name ?? '').replace(/\s+/g, ' ').trim();
const regularOf = (p) => p.price_range?.minimum_price?.regular_price?.value;
// Does the shop's own figure say another weight, or more pieces, than the name?
const contradicted = (p) => {
  const bought = regularOf(p) / p.cost_per_unit;
  if (!Number.isFinite(bought)) return false;
  if (/τεμάχιο/i.test(p.unit_measurement ?? '')) return Math.round(bought) >= 2 && statedPieces(p.name) !== Math.round(bought);
  const qty = netQuantity(p.name)?.qty;
  return Boolean(qty) && Math.abs((bought * 1000) / qty - 1) > 0.03;
};

/** Map of barcode → what the other stores call it. Read only. */
async function namesElsewhere(prisma, barcodes) {
  const ids = await productIdsByBarcode(prisma, barcodes);
  const rows = await prisma.$queryRawUnsafe(
    `SELECT product_id::text AS id, item_name AS name FROM chain_product_mappings
     WHERE product_id = ANY($1::uuid[]) AND supermarket <> 'galaxias' AND item_name IS NOT NULL`,
    [...new Set(ids.values())],
  );
  const byId = new Map();
  for (const r of rows) byId.set(r.id, [...(byId.get(r.id) ?? []), r.name]);
  return new Map(barcodes.map((b) => [b, byId.get(ids.get(b)) ?? []]));
}

/** `elsewhere`: what the other stores call the same barcode; undefined when nobody looked. */
export function nameOnShelf(p, elsewhere) {
  const facts = { price: regularOf(p), perUnit: p.cost_per_unit, measure: p.unit_measurement, elsewhere };
  return trueSize(shelfPack(wholeName(clean(p.name), facts), facts.price, facts.perUnit, elsewhere), facts);
}

/** product of the shop → its name on the shelf. */
export async function shelfNames(prisma, products) {
  const unclear = products.filter((p) => COUNTED.test(clean(p.name)) || CUT_OFF.test(clean(p.name)) || contradicted(p)).map((p) => String(p.sku));
  const elsewhere = unclear.length ? await namesElsewhere(prisma, unclear) : new Map();
  return (p) => nameOnShelf(p, elsewhere.get(String(p.sku)));
}
