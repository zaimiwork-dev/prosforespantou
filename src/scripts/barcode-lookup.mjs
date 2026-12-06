// Ask a store's own site search about every barcode we hold (2026-12-06,
// owner: «we need a way to register all of our items in barcodes, that is the
// number one priority»). Μασούτης, My Market and AB give no barcode in their
// item data, but their search answers a barcode with their own item
// (lib/store-barcode-search). A hit = proof that the store's item code carries
// that barcode → item_barcodes (source 'store-search'), and the barcode-links
// step turns it into links with every other store's item with that barcode.
//
//   CHAIN=masoutis node src/scripts/barcode-lookup.mjs
//   CHAIN=mymarket LIMIT=200 DRY_RUN=1 node src/scripts/barcode-lookup.mjs
//   CHAIN=ab …   # GitHub runners only (ab.gr blocks the dev PC); needs Playwright Chromium
//
// Which barcodes, in order: every distinct barcode in item_barcodes (Γαλαξίας,
// Bazaar, Wolt, …) that this store does not already have tied to an item code;
// first those our catalog already files under a product this store sells,
// then those on offer anywhere now, then the rest. Every answer is remembered
// in barcode_lookups, so a barcode is asked again only when due (a miss after
// MISS_RECHECK_DAYS, a hit after HIT_RECHECK_DAYS). Polite: one request at a
// time, PACE_MS apart; stops at MAX_MINUTES or after 15 failures in a row.
//
// dotenv first (ESM hoist trap).
import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });
dotenv.config();

const { STORE_SEARCHES, decideLookup } = await import('./lib/store-barcode-search.mjs');
const { pace, envInt } = await import('./lib/polite-http.mjs');

const CHAIN = process.env.CHAIN;
if (!STORE_SEARCHES[CHAIN]) {
  console.error(`CHAIN must be one of: ${Object.keys(STORE_SEARCHES).join(', ')}`);
  process.exit(1);
}
const DRY_RUN = process.env.DRY_RUN === '1';
const LIMIT = envInt('LIMIT', 2500);
const PACE_MS = envInt('PACE_MS', 1000);
const MISS_RECHECK_DAYS = envInt('MISS_RECHECK_DAYS', 90);
const HIT_RECHECK_DAYS = envInt('HIT_RECHECK_DAYS', 365);
const MAX_MINUTES = envInt('MAX_MINUTES', 50);
const MAX_FAILS_IN_A_ROW = 15;

async function run() {
  const { default: prisma } = await import('../lib/prisma.ts');
  const { recordItemBarcodes } = await import('./lib/item-barcodes.mjs');
  const { isUniversalGtin } = await import('../lib/gtin.ts');
  const deadline = Date.now() + MAX_MINUTES * 60_000;

  const candidates = await prisma.$queryRawUnsafe(`
    WITH live AS (
      SELECT DISTINCT supermarket, chain_itemcode FROM discounts WHERE is_active AND chain_itemcode IS NOT NULL
    ), here AS (
      SELECT DISTINCT product_id FROM chain_product_mappings WHERE supermarket = $1
    ), bc AS (
      SELECT b.barcode,
             array_agg(DISTINCT b.name) AS names,
             bool_or(l.supermarket IS NOT NULL) AS on_offer,
             bool_or(h.product_id IS NOT NULL) AS sold_here
      FROM item_barcodes b
      LEFT JOIN live l ON l.supermarket = b.chain AND l.chain_itemcode = b.chain_itemcode
      LEFT JOIN chain_product_mappings m ON m.supermarket = b.chain AND m.chain_itemcode = b.chain_itemcode
      LEFT JOIN here h ON h.product_id = m.product_id
      WHERE b.chain <> $1 OR b.chain_itemcode IS NULL
      GROUP BY b.barcode
    )
    SELECT bc.barcode, bc.names, bc.on_offer, bc.sold_here FROM bc
    WHERE NOT EXISTS (SELECT 1 FROM item_barcodes x WHERE x.chain = $1 AND x.barcode = bc.barcode AND x.chain_itemcode IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM barcode_lookups q WHERE q.chain = $1 AND q.barcode = bc.barcode
                      AND q.checked_at > now() - (CASE WHEN q.results = 1 THEN $3::int ELSE $2::int END) * interval '1 day')
    ORDER BY bc.sold_here DESC, bc.on_offer DESC, random()
    LIMIT $4`, CHAIN, MISS_RECHECK_DAYS, HIT_RECHECK_DAYS, LIMIT);
  // Universal GTINs only: a store answers an in-store code (Γαλαξίας's 2…
  // weighed and deli items) with whatever ITS code means — lib/gtin.
  const todo = candidates.filter((t) => isUniversalGtin(t.barcode));
  const soldHere = todo.filter((t) => t.sold_here).length;
  const onOffer = todo.filter((t) => t.on_offer).length;
  console.log(`🔎 ${CHAIN}: ${todo.length} barcodes to ask (${soldHere} filed under a product ${CHAIN} sells, ${onOffer} on offer somewhere)${DRY_RUN ? ' (DRY_RUN — nothing written)' : ''}`);

  const search = STORE_SEARCHES[CHAIN]();
  const tally = { asked: 0, hit: 0, none: 0, ambiguous: 0, sizeHeld: 0, failed: 0 };
  const lookups = [];
  const hits = [];
  let failsInARow = 0;
  let stopReason = 'done';

  async function flush() {
    if (DRY_RUN || !lookups.length) { lookups.length = 0; hits.length = 0; return; }
    const rows = lookups.splice(0);
    await prisma.$executeRawUnsafe(
      `INSERT INTO barcode_lookups (chain, barcode, chain_itemcode, name, results, checked_at)
       SELECT $1, v.barcode, v.code, v.name, v.results, CURRENT_TIMESTAMP
       FROM unnest($2::text[], $3::text[], $4::text[], $5::int[]) AS v(barcode, code, name, results)
       ON CONFLICT (chain, barcode) DO UPDATE SET chain_itemcode = EXCLUDED.chain_itemcode, name = EXCLUDED.name,
         results = EXCLUDED.results, checked_at = EXCLUDED.checked_at`,
      CHAIN, rows.map((r) => r.barcode), rows.map((r) => r.code), rows.map((r) => r.name), rows.map((r) => r.results));
    if (hits.length) await recordItemBarcodes(prisma, hits.splice(0));
  }

  for (const t of todo) {
    if (Date.now() > deadline) { stopReason = `time budget ${MAX_MINUTES} min`; break; }
    tally.asked++;
    let items;
    try {
      items = await search(t.barcode);
      failsInARow = 0;
    } catch (e) {
      tally.failed++;
      failsInARow++;
      if (failsInARow === 1 || failsInARow % 5 === 0) console.log(`   ⚠️ ${t.barcode}: ${e.message}`);
      if (failsInARow >= MAX_FAILS_IN_A_ROW) { stopReason = `${MAX_FAILS_IN_A_ROW} failures in a row (site down or refusing us)`; break; }
      await pace(PACE_MS * 3);
      continue;
    }
    const d = decideLookup(items, t.names);
    lookups.push({ barcode: t.barcode, code: d.code, name: d.name, results: d.results });
    if (d.results === 1) {
      tally.hit++;
      hits.push({ source: 'store-search', chain: CHAIN, sourceItemId: d.code, name: d.name, barcode: t.barcode, chainItemcode: d.code, matchedVia: 'store-search' });
      if (tally.hit <= 5) console.log(`   ✓ ${t.barcode} → ${d.code} «${d.name}» (we know it as «${t.names[0]}»)`);
    } else if (d.results === 0) tally.none++;
    else if (d.results === -1) {
      tally.sizeHeld++;
      if (tally.sizeHeld <= 5) console.log(`   ≠ size: ${t.barcode} → ${d.code} «${d.name}» vs «${t.names[0]}»`);
    } else tally.ambiguous++;
    if (lookups.length >= 50) await flush();
    if (tally.asked % 250 === 0) console.log(`   … ${tally.asked}/${todo.length}: ${JSON.stringify(tally)}`);
    await pace(PACE_MS);
  }
  await flush();

  const rate = tally.asked ? Math.round((100 * tally.hit) / tally.asked) : 0;
  console.log(`🏁 ${CHAIN}: ${JSON.stringify(tally)} — hit rate ${rate}% — stopped: ${stopReason}`);
  if (!DRY_RUN) {
    const [cov] = await prisma.$queryRawUnsafe(`
      SELECT COUNT(DISTINCT d.chain_itemcode)::int AS items,
             COUNT(DISTINCT d.chain_itemcode) FILTER (WHERE EXISTS (
               SELECT 1 FROM item_barcodes b WHERE b.chain = d.supermarket AND b.chain_itemcode = d.chain_itemcode))::int AS with_barcode
      FROM discounts d WHERE d.is_active AND d.supermarket = $1 AND d.chain_itemcode IS NOT NULL`, CHAIN);
    console.log(`   ${CHAIN} live offers with a barcode now: ${cov.with_barcode} of ${cov.items}`);
  }
  await prisma.$disconnect();
  if (stopReason.includes('failures in a row')) process.exitCode = 1;
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
