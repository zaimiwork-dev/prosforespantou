// Deduced barcodes for the stores that publish none (owner 2026-12-06: «we
// need to find the barcodes somehow»). lib/barcode-inference decides; this
// script feeds it and keeps item_barcodes rows of source 'inferred' in step
// with it — a full refresh every run, so a verdict that changes (or an item
// that gets its own barcode) drops the deduction the next night.
//
//   DRY_RUN=1 node src/scripts/barcodes-from-verdicts.mjs   # counts + samples, writes nothing
//   node src/scripts/barcodes-from-verdicts.mjs
//
// Nightly in the resolvers job: after barcode_links, before gtin_fold.
// Readers: fold-onto-gtin uses these rows (the item moves onto the GTIN's
// Product, its mapping marked matched_via 'inferred'); barcode-links and
// barcodes-from-wolt-images ignore them — a deduction is never proof.
//
// dotenv first (ESM hoist trap).
import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });
dotenv.config();

const DRY_RUN = process.env.DRY_RUN === '1';
const SOURCE = 'inferred';
// 'product-barcode' verdicts come from our own product records (barcode-links
// step 3): after a fold they would only confirm the deduction itself.
const SKIP_MODELS = ['product-barcode'];

async function run() {
  const { default: prisma } = await import('../lib/prisma.ts');
  const { inferBarcodes, INFER_CHAINS } = await import('../lib/barcode-inference.ts');

  const [proven, verdictRows] = await Promise.all([
    prisma.$queryRawUnsafe(`SELECT chain, chain_itemcode AS code, barcode FROM item_barcodes
                            WHERE chain_itemcode IS NOT NULL AND source <> $1`, SOURCE),
    prisma.$queryRawUnsafe(`SELECT chain_a, code_a, name_a, chain_b, code_b, name_b, model FROM comparison_verdicts
                            WHERE verdict = 'same' AND code_a IS NOT NULL AND code_b IS NOT NULL
                              AND model <> ALL ($1::text[]) AND (chain_a = ANY ($2::text[]) OR chain_b = ANY ($2::text[]))`,
    SKIP_MODELS, INFER_CHAINS),
  ]);
  // A product's other GTINs (product_barcodes, merge-barcode-aliases) count as
  // its main one: partners holding two aliases of one product agree.
  const mainOf = new Map((await prisma.$queryRawUnsafe(
    `SELECT a.barcode, p.barcode AS main FROM product_barcodes a JOIN products p ON p.id = a.product_id
     WHERE p.barcode IS NOT NULL AND p.merged_into IS NULL`)).map((r) => [r.barcode, r.main]));
  const gtinsOf = new Map();
  for (const r of proven) {
    const k = `${r.chain}#${r.code}`;
    gtinsOf.set(k, (gtinsOf.get(k) ?? new Set()).add(mainOf.get(r.barcode) ?? r.barcode));
  }
  const verdicts = verdictRows.map((r) => ({
    chainA: r.chain_a, codeA: r.code_a, nameA: r.name_a, chainB: r.chain_b, codeB: r.code_b, nameB: r.name_b, model: r.model,
  }));
  const { inferred, skipped } = inferBarcodes({ verdicts, gtinsOf });

  const byChain = {};
  for (const x of inferred) byChain[x.chain] = (byChain[x.chain] || 0) + 1;
  console.log(`🔎 'same' verdicts read: ${verdicts.length}; barcodes deduced: ${inferred.length} ${JSON.stringify(byChain)}`);
  console.log(`   held back: ${JSON.stringify(skipped)}`);
  for (const x of [...inferred].sort(() => Math.random() - 0.5).slice(0, 15)) {
    console.log(`     ${x.chain} «${x.name}» → ${x.gtin} (${x.via})`);
  }

  const existing = await prisma.$queryRawUnsafe(
    `SELECT chain, source_item_id AS code, barcode, matched_via AS via FROM item_barcodes WHERE source = $1`, SOURCE);
  const want = new Map(inferred.map((x) => [`${x.chain}#${x.code}#${x.gtin}`, x]));
  const stale = existing.filter((e) => !want.has(`${e.chain}#${e.code}#${e.barcode}`));
  const had = new Set(existing.map((e) => `${e.chain}#${e.code}#${e.barcode}`));
  const fresh = inferred.filter((x) => !had.has(`${x.chain}#${x.code}#${x.gtin}`));
  console.log(`   item_barcodes '${SOURCE}': ${existing.length} now → ${fresh.length} new, ${stale.length} dropped`);
  if (DRY_RUN) {
    for (const e of stale.slice(0, 10)) console.log(`     − ${e.chain} ${e.code} ${e.barcode}`);
    console.log('🏁 deduced barcodes done (DRY_RUN — nothing written)');
    await prisma.$disconnect();
    return;
  }

  // One transaction: the fold never sees half a refresh.
  await prisma.$transaction(async (tx) => {
    if (stale.length) {
      await tx.$executeRawUnsafe(`DELETE FROM item_barcodes b USING unnest($1::text[], $2::text[], $3::text[]) AS v(chain, code, barcode)
        WHERE b.source = $4 AND b.chain = v.chain AND b.source_item_id = v.code AND b.barcode = v.barcode`,
      stale.map((e) => e.chain), stale.map((e) => e.code), stale.map((e) => e.barcode), SOURCE);
    }
    for (let i = 0; i < inferred.length; i += 1000) {
      const chunk = inferred.slice(i, i + 1000);
      await tx.$executeRawUnsafe(`INSERT INTO item_barcodes (source, chain, source_item_id, name, barcode, chain_itemcode, matched_via)
        SELECT $1, v.chain, v.code, v.name, v.barcode, v.code, v.via
        FROM unnest($2::text[], $3::text[], $4::text[], $5::text[], $6::text[]) AS v(chain, code, name, barcode, via)
        ON CONFLICT (source, chain, source_item_id, barcode) DO UPDATE SET
          name = EXCLUDED.name, matched_via = EXCLUDED.matched_via, last_seen_at = CURRENT_TIMESTAMP`,
      SOURCE, chunk.map((x) => x.chain), chunk.map((x) => x.code), chunk.map((x) => x.name), chunk.map((x) => x.gtin),
      chunk.map((x) => `verdict:${x.via}`));
    }
  }, { timeout: 120_000, maxWait: 30_000 });
  console.log(`🏁 deduced barcodes done: ${inferred.length} kept, ${fresh.length} new, ${stale.length} dropped`);
  await prisma.$disconnect();
}

run().catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
