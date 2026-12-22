// The aisle each store keeps an item in («Πρωινά > Δημητριακά»), saved by every
// catalogue run on chain_product_mappings.aisle. It says what a product is when
// its name misleads («δημητριακά με μήλο»): lib/shelf-aisles, read every night by
// scripts/backfill-browse.mts. Batched, and only rows that change are written.
//
// The column is made by scripts/ensure-item-aisles.mjs; until then nothing is saved.

const BATCH = 1000;
const MAX = 160;

/**
 * `aisle` as the store writes it; else `category`, the «department/aisle» the
 * older importers pass («Μανάβικο/Σαλάτες», «freska/froyta»), as «Μανάβικο > Σαλάτες».
 * Null when the source gave none.
 */
export function aisleText(item) {
  const text = item?.aisle || String(item?.category ?? '').replace('/', ' > ');
  return String(text).replace(/\s+/g, ' ').trim().slice(0, MAX) || null;
}

export async function hasAisleColumn(prisma) {
  const [row] = await prisma.$queryRawUnsafe(
    `SELECT EXISTS (SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'chain_product_mappings' AND column_name = 'aisle') AS ok`);
  return Boolean(row?.ok);
}

/** items: [{ chainItemcode, aisle | category }] of ONE store. An item without an aisle keeps the one it has. */
export async function recordItemAisles(prisma, chain, items) {
  const byCode = new Map();
  for (const it of items) {
    const aisle = aisleText(it);
    if (it?.chainItemcode && aisle) byCode.set(String(it.chainItemcode), aisle);
  }
  const pairs = [...byCode];
  if (pairs.length === 0 || !(await hasAisleColumn(prisma))) return { items: pairs.length, updated: 0 };
  let updated = 0;
  for (let i = 0; i < pairs.length; i += BATCH) {
    const chunk = pairs.slice(i, i + BATCH);
    updated += await prisma.$executeRawUnsafe(
      `UPDATE chain_product_mappings m SET aisle = v.aisle
       FROM unnest($1::text[], $2::text[]) AS v(code, aisle)
       WHERE m.supermarket = $3 AND m.chain_itemcode = v.code AND m.aisle IS DISTINCT FROM v.aisle`,
      chunk.map((p) => p[0]), chunk.map((p) => p[1]), chain,
    );
  }
  return { items: pairs.length, updated };
}
