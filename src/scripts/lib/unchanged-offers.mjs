// The offers a run saw exactly where it left them: same SKU, same product, same
// price, still live. ~98% of a normal night. They are saved in bulk (one
// statement per 250) before the others go through matchItem/writeOffer one by
// one: My Market's 5,976 offers took 24 minutes of single queries (2026-12-22),
// and one slow night the job was cut off at 60.
//
// An offer takes this path only when the one-by-one path would have done
// nothing but refresh its row. Anything else (new, moved price, back after it
// ended, no product, a barcode that may prove another product, a pack-size
// doubt, a SKU listed twice) is left out and goes one by one.
//
// No prisma import: the caller passes its client.
import { chunked } from './snapshot-seen.mjs';

const BATCH = 250;
const code = (item) => (item.chainItemcode == null || item.chainItemcode === '' ? null : String(item.chainItemcode));

/**
 * Which items can be saved in bulk. Pure.
 *   mappings   Map SKU → { productId, matchedVia }
 *   existing   Map SKU → the offer's row
 *   barcodeOf  item → barcode that may tie it to a product, or null
 *   inCatalog  Set of those barcodes that belong to some product
 *   sizeFits   (item, productId, provenByBarcode) → true only without any doubt
 */
export function pickUnchanged(items, { mappings, existing, storeId, barcodeOf, inCatalog, sizeFits }) {
  const times = new Map();
  for (const it of items) times.set(code(it), (times.get(code(it)) ?? 0) + 1);
  const picked = [];
  for (const item of items) {
    const sku = code(item);
    if (!sku || times.get(sku) > 1) continue;
    const mapping = mappings.get(sku);
    const row = existing.get(sku);
    if (!mapping || !row) continue;
    if (!row.isActive || row.productId !== mapping.productId || row.discountedPrice !== item.price || row.storeId !== storeId) continue;
    const proven = mapping.matchedVia === 'barcode';
    const barcode = proven ? null : barcodeOf(item);
    if (barcode && inCatalog.has(barcode)) continue;
    if (!sizeFits(item, mapping.productId, proven)) continue;
    picked.push({ item, row });
  }
  return picked;
}

const COLUMNS = {
  productName: ['product_name', 'text'],
  category: ['category', 'text'],
  subcategory: ['subcategory', 'text'],
  discountedPrice: ['discounted_price', 'float8'],
  originalPrice: ['original_price', 'float8'],
  discountPercent: ['discount_percent', 'float8'],
  offerType: ['offer_type', 'text'],
  validFrom: ['valid_from', 'timestamp'],
  validUntil: ['valid_until', 'timestamp'],
  datesFromSource: ['dates_from_source', 'bool'],
  imageUrl: ['image_url', 'text'],
  description: ['description', 'text'],
};
const FIELDS = Object.keys(COLUMNS);
const toText = (v) => (v == null ? null : v instanceof Date ? v.toISOString() : String(v));
// A field nobody filled in would be written as «nothing» over what is there.
const valueOf = (r, f) => {
  if (r.data[f] === undefined) throw new Error(`unchanged offer ${r.id} has no ${f}`);
  return toText(r.data[f]);
};

/** rows: [{ id, productId, data }]. Returns the ids written; a row that changed meanwhile is not.
 *  Their place in the lists (hot_score) is not touched: recompute-hotness works it out. */
export async function saveUnchanged(prisma, rows, retry) {
  const set = FIELDS.map((f) => `${COLUMNS[f][0]} = v.${COLUMNS[f][0]}::${COLUMNS[f][1]}`).join(', ');
  const names = FIELDS.map((f) => COLUMNS[f][0]).join(', ');
  const arrays = FIELDS.map((_, i) => `$${i + 4}::text[]`).join(', ');
  // updated_at is this process's clock, as Prisma's own updates: the end of the
  // run compares it with the run's start.
  const sql = `UPDATE discounts d SET ${set}, updated_at = $3::text::timestamp
    FROM unnest($1::uuid[], $2::uuid[], ${arrays}) AS v(id, product, ${names})
    WHERE d.id = v.id AND d.product_id = v.product AND d.is_active AND d.discounted_price = v.discounted_price::float8
    RETURNING d.id::text AS id`;
  const written = new Set();
  for (const batch of chunked(rows, BATCH)) {
    const done = await retry('save unchanged offers', () => prisma.$queryRawUnsafe(
      sql,
      batch.map((r) => r.id),
      batch.map((r) => r.productId),
      new Date().toISOString(),
      ...FIELDS.map((f) => batch.map((r) => valueOf(r, f))),
    ));
    for (const r of done) written.add(r.id);
  }
  return written;
}
