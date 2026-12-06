// One product, several barcodes (owner 2026-12-07: «yes do the barcode aliases»).
// Nightly in the resolvers job, after inferred_barcodes and before gtin_fold;
// also by hand.
//
//   DRY_RUN=1 node src/scripts/merge-barcode-aliases.mjs    # plan + samples, writes nothing
//   LIMIT=50 node src/scripts/merge-barcode-aliases.mjs     # apply the first 50 merges only
//   LOG_FILE=aliases.jsonl node src/scripts/merge-barcode-aliases.mjs
//
// lib/barcode-aliases decides which Product records are one product under two
// or three GTINs (a store item answers to all of them and the names agree on
// brand, size, flavour and wording). Applied here: the other records fold whole
// into the one most stores already use — their store items, offers, price
// history, name cache, review suggestions and watchers move with them — get
// products.merged_into (kept, hidden, reversible from the log), and their GTINs
// go into product_barcodes, so every later barcode lookup lands on the kept
// record (lib/barcode-products). The next step, fold-onto-gtin, then moves
// store items that carry one of those GTINs but hang from yet another record.
//
// dotenv first (ESM hoist trap).
import dotenv from 'dotenv';
import fs from 'node:fs';

dotenv.config({ path: '.env.local' });
dotenv.config();

const DRY_RUN = process.env.DRY_RUN === '1';
const LIMIT = Number(process.env.LIMIT) > 0 ? Number(process.env.LIMIT) : Infinity;
const LOG_FILE = process.env.LOG_FILE || null;
const CHUNK = 50;
// Retired chains (lib/constants RETIRED_SUPERMARKET_IDS) bring no evidence.
const SKIP_CHAINS = ['kritikos'];

async function run() {
  const { default: prisma } = await import('../lib/prisma.ts');
  const { planBarcodeAliases } = await import('../lib/barcode-aliases.ts');

  // Deduced GTINs (source 'inferred', barcodes-from-verdicts) are never proof.
  const [itemGtins, mappings, products, verdicts, aliases] = await Promise.all([
    prisma.$queryRawUnsafe(`SELECT chain, chain_itemcode AS code, barcode FROM item_barcodes
                            WHERE chain_itemcode IS NOT NULL AND source <> 'inferred' AND chain <> ALL ($1::text[])`, SKIP_CHAINS),
    prisma.$queryRawUnsafe(`SELECT supermarket AS chain, chain_itemcode AS code, product_id::text AS "productId" FROM chain_product_mappings`),
    prisma.$queryRawUnsafe(`SELECT id::text, name, brand, barcode, merged_into::text AS "mergedIntoId" FROM products`),
    prisma.$queryRawUnsafe(`SELECT chain_a, code_a, chain_b, code_b FROM comparison_verdicts
                            WHERE verdict = 'different' AND code_a IS NOT NULL AND code_b IS NOT NULL`),
    prisma.$queryRawUnsafe(`SELECT barcode, product_id::text AS "productId" FROM product_barcodes`),
  ]);
  const differentWith = new Map();
  const judge = (a, b) => differentWith.set(a, (differentWith.get(a) ?? new Set()).add(b));
  for (const v of verdicts) {
    judge(`${v.chain_a}#${v.code_a}`, `${v.chain_b}#${v.code_b}`);
    judge(`${v.chain_b}#${v.code_b}`, `${v.chain_a}#${v.code_a}`);
  }

  const plan = planBarcodeAliases({ itemGtins, mappings, products, aliases, differentWith });
  console.log(`🔎 records to merge under one product (several barcodes): ${plan.merges.length}; items already on one product: ${plan.already}`);
  console.log(`   held back: ${JSON.stringify(plan.skipped)}`);
  for (const m of [...plan.merges].sort(() => Math.random() - 0.5).slice(0, 12)) console.log(`     «${m.fromName}» → «${m.intoName}» (${m.barcode})`);
  for (const r of plan.refused.slice(0, 12)) console.log(`     ≠ ${r.reason}: «${r.a}» | «${r.b}»`);

  const todo = plan.merges.slice(0, LIMIT);
  if (DRY_RUN || todo.length === 0) {
    console.log(`🏁 aliases done${DRY_RUN ? ' (DRY_RUN — nothing written)' : ' (nothing to merge)'}`);
    await prisma.$disconnect();
    return;
  }

  const S = `unnest($1::uuid[], $2::uuid[]) AS v(shell, into_id)`;
  const tally = { merged: 0, aliases: 0, items: 0 };
  for (let i = 0; i < todo.length; i += CHUNK) {
    const chunk = todo.slice(i, i + CHUNK);
    const log = [];
    let items = 0;
    let added = 0;
    await prisma.$transaction(async (tx) => {
      // Both records still live (a person, or another run, may have moved them since the plan).
      const ids = [...new Set(chunk.flatMap((m) => [m.from, m.into]))];
      const liveIds = new Set((await tx.$queryRawUnsafe(`SELECT id::text FROM products WHERE id = ANY ($1::uuid[]) AND merged_into IS NULL`, ids)).map((r) => r.id));
      const rows = chunk.filter((m) => liveIds.has(m.from) && liveIds.has(m.into));
      if (rows.length === 0) return;
      const args = [rows.map((m) => m.from), rows.map((m) => m.into)];
      items = await tx.$executeRawUnsafe(`UPDATE chain_product_mappings m SET product_id = v.into_id, verified_at = CURRENT_TIMESTAMP
        FROM ${S} WHERE m.product_id = v.shell`, ...args);
      await tx.$executeRawUnsafe(`UPDATE discounts d SET product_id = v.into_id FROM ${S} WHERE d.product_id = v.shell`, ...args);
      await tx.$executeRawUnsafe(`UPDATE price_snapshots s SET product_id = v.into_id FROM ${S} WHERE s.product_id = v.shell`, ...args);
      await tx.$executeRawUnsafe(`UPDATE match_cache c SET product_id = v.into_id FROM ${S} WHERE c.product_id = v.shell`, ...args);
      await tx.$executeRawUnsafe(`UPDATE pending_matches q SET suggested_product_id = v.into_id FROM ${S} WHERE q.suggested_product_id = v.shell`, ...args);
      await tx.$executeRawUnsafe(`UPDATE product_watches w SET product_id = v.into_id FROM ${S} WHERE w.product_id = v.shell`, ...args);
      // The kept record keeps its own picture/brand/size; the other only fills gaps.
      await tx.$executeRawUnsafe(`UPDATE products t SET image_url = COALESCE(t.image_url, s.image_url), brand = COALESCE(t.brand, s.brand),
          unit_info = COALESCE(t.unit_info, s.unit_info)
        FROM ${S} JOIN products s ON s.id = v.shell WHERE t.id = v.into_id`, ...args);
      await tx.$executeRawUnsafe(`UPDATE products p SET merged_into = v.into_id FROM ${S} WHERE p.id = v.shell`, ...args);
      // Records merged into the folded one earlier now point at the kept one (no chains).
      await tx.$executeRawUnsafe(`UPDATE products p SET merged_into = v.into_id FROM ${S} WHERE p.merged_into = v.shell`, ...args);
      await tx.$executeRawUnsafe(`UPDATE product_barcodes a SET product_id = v.into_id FROM ${S} WHERE a.product_id = v.shell`, ...args);
      const al = rows.filter((m) => m.barcode);
      if (al.length) {
        added = await tx.$executeRawUnsafe(`INSERT INTO product_barcodes (barcode, product_id, source)
          SELECT v.barcode, v.product_id, 'alias' FROM unnest($1::text[], $2::uuid[]) AS v(barcode, product_id)
          ON CONFLICT (barcode) DO UPDATE SET product_id = EXCLUDED.product_id`, al.map((m) => m.barcode), al.map((m) => m.into));
      }
      for (const m of rows) log.push({ ...m, at: new Date().toISOString() });
    }, { timeout: 120_000, maxWait: 30_000 });
    // Committed: only now count and log it.
    tally.merged += log.length;
    tally.aliases += added;
    tally.items += items;
    if (LOG_FILE && log.length) fs.appendFileSync(LOG_FILE, log.map((l) => JSON.stringify(l)).join('\n') + '\n');
  }
  console.log(`   merged ${tally.merged} records (${tally.items} store items moved with them); ${tally.aliases} barcodes recorded as aliases${LOG_FILE ? ` (log: ${LOG_FILE})` : ''}`);

  const { revalidateSite } = await import('./lib/revalidate-site.mjs');
  await revalidateSite('merge-barcode-aliases');
  console.log('🏁 aliases done');
  await prisma.$disconnect();
}

run().catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
