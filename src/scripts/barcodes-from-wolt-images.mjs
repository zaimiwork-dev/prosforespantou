// Barcodes written in the Wolt picture links we already hold (2026-12-06).
// Older Wolt pictures are named «<uuid>_<store item code>_<GTIN>.png»
// (lib/wolt-image-codes), so each one proves which barcode a store item code
// carries — no name matching. Recorded in item_barcodes (source 'wolt-image',
// chain_itemcode set, matched_via 'wolt-image'); the nightly barcode-links step
// then links the item to every other store's item with that barcode.
//
//   DRY_RUN=1 node src/scripts/barcodes-from-wolt-images.mjs   # report only
//   node src/scripts/barcodes-from-wolt-images.mjs
//
// Safe by construction:
//  - a folder counts only when ≥90% of its codes are one store's item codes;
//  - one barcode per code only (a code over several barcodes is often a range
//    of flavours sold under one shelf code — left out);
//  - a code that already carries a DIFFERENT barcode is left alone;
//  - a barcode the pictures give to two codes of one store is left out.
// Idempotent; re-run any time.
//
// dotenv first (ESM hoist trap).
import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });
dotenv.config();

const DRY_RUN = process.env.DRY_RUN === '1';

async function run() {
  const { default: prisma } = await import('../lib/prisma.ts');
  const { parseWoltImage, folderChains } = await import('../lib/wolt-image-codes.ts');
  const { recordItemBarcodes } = await import('./lib/item-barcodes.mjs');

  const links = await prisma.$queryRawUnsafe(`
    SELECT image_url AS url FROM products WHERE image_url LIKE '%menu-images%'
    UNION SELECT image_url FROM discounts WHERE image_url LIKE '%menu-images%'
    UNION SELECT image_url FROM pending_matches WHERE image_url LIKE '%menu-images%'`);
  const parsed = links.map((l) => parseWoltImage(l.url)).filter(Boolean);

  const mappings = await prisma.chainProductMapping.findMany({ select: { supermarket: true, chainItemcode: true } });
  const codesByChain = new Map();
  for (const m of mappings) {
    if (!codesByChain.has(m.supermarket)) codesByChain.set(m.supermarket, new Set());
    codesByChain.get(m.supermarket).add(m.chainItemcode);
  }
  const chainOf = folderChains(parsed, codesByChain);
  console.log(`🖼  picture links: ${links.length}, with a code: ${parsed.length}; folders → ${JSON.stringify(Object.fromEntries(chainOf))}`);

  // chain|code → Set(barcodes) across every picture of that item.
  const byItem = new Map();
  for (const p of parsed) {
    const chain = chainOf.get(p.folder);
    if (!chain) continue;
    const k = `${chain}|${p.code}`;
    if (!byItem.has(k)) byItem.set(k, new Set());
    for (const b of p.barcodes) byItem.get(k).add(b);
  }

  const existing = await prisma.$queryRawUnsafe(
    `SELECT chain, chain_itemcode AS code, barcode FROM item_barcodes WHERE chain_itemcode IS NOT NULL AND source NOT IN ('wolt-image', 'inferred')`);
  const knownByItem = new Map();
  for (const r of existing) {
    const k = `${r.chain}|${r.code}`;
    if (!knownByItem.has(k)) knownByItem.set(k, new Set());
    knownByItem.get(k).add(r.barcode);
  }

  const codesPerBarcode = new Map();
  for (const [k, set] of byItem) {
    if (set.size !== 1) continue;
    const [chain] = k.split('|');
    const bk = `${chain}|${[...set][0]}`;
    codesPerBarcode.set(bk, (codesPerBarcode.get(bk) ?? 0) + 1);
  }

  const rows = [];
  const skipped = { severalBarcodes: 0, disagrees: 0, sharedBarcode: 0, alreadyKnown: 0 };
  for (const [k, set] of byItem) {
    const [chain, code] = k.split('|');
    if (set.size !== 1) { skipped.severalBarcodes++; continue; }
    const barcode = [...set][0];
    const known = knownByItem.get(k);
    if (known && !known.has(barcode)) { skipped.disagrees++; continue; }
    if ((codesPerBarcode.get(`${chain}|${barcode}`) ?? 0) > 1) { skipped.sharedBarcode++; continue; }
    if (known) skipped.alreadyKnown++;
    rows.push({ source: 'wolt-image', chain, sourceItemId: code, name: code, barcode, chainItemcode: code, matchedVia: 'wolt-image' });
  }
  // A readable name for the row: the store's own item name when we have it.
  const names = new Map((await prisma.$queryRawUnsafe(
    `SELECT m.supermarket AS chain, m.chain_itemcode AS code, COALESCE(m.item_name, p.name) AS name
     FROM chain_product_mappings m JOIN products p ON p.id = m.product_id`)).map((r) => [`${r.chain}|${r.code}`, r.name]));
  for (const r of rows) r.name = names.get(`${r.chain}|${r.chainItemcode}`) || r.name;

  const perChain = {};
  for (const r of rows) perChain[r.chain] = (perChain[r.chain] ?? 0) + 1;
  console.log(`   items: ${byItem.size}; to record ${rows.length} ${JSON.stringify(perChain)} (of which ${skipped.alreadyKnown} confirm a barcode we had); left out: ${JSON.stringify(skipped)}`);
  for (const r of rows.slice(0, 8)) console.log(`     ${r.chain} ${r.chainItemcode} → ${r.barcode}  «${r.name}»`);

  if (!DRY_RUN && rows.length) {
    const res = await recordItemBarcodes(prisma, rows);
    console.log(`   written: ${res.written}`);
  }
  await prisma.$disconnect();
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
