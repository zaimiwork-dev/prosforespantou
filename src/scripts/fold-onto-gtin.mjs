// One Product per universal GTIN (owner 2026-12-06: «we need a universal one so
// we can make a good comparison … products are not all over the place»).
// Nightly in the resolvers job, after barcode_links; also by hand.
//
//   DRY_RUN=1 node src/scripts/fold-onto-gtin.mjs     # plan + samples, writes nothing
//   LIMIT=50 node src/scripts/fold-onto-gtin.mjs      # apply the first 50 folds only
//   LOG_FILE=folds.jsonl node src/scripts/fold-onto-gtin.mjs
//   RECOVER_LOG=folds.jsonl node src/scripts/fold-onto-gtin.mjs   # finish moves of a run that stopped early
//
// lib/gtin-fold decides: a store item whose own universal GTIN is known but
// which hangs from another Product record moves onto the GTIN's Product. Moved
// with the item, scoped to that store + item code: its mapping (matched_via
// 'barcode', or 'inferred' when its only GTIN is deduced — barcodes-from-verdicts),
// its offers, its price history, its watchers, this store's name
// cache. A record left with no store item at all is folded whole: its other
// rows follow and it gets products.merged_into (kept, hidden from the catalog —
// soft and reversible; the log says what moved where).
//
// dotenv first (ESM hoist trap).
import dotenv from 'dotenv';
import fs from 'node:fs';

dotenv.config({ path: '.env.local' });
dotenv.config();

const DRY_RUN = process.env.DRY_RUN === '1';
const LIMIT = Number(process.env.LIMIT) > 0 ? Number(process.env.LIMIT) : Infinity;
const LOG_FILE = process.env.LOG_FILE || null;
// Items per transaction; CHUNK=25 when the database is busy (12-07: a 100-item
// chunk ran past the 120 s transaction limit while the site was re-rendering).
const CHUNK = Number(process.env.CHUNK) > 0 ? Number(process.env.CHUNK) : 100;
// Retired chains (lib/constants RETIRED_SUPERMARKET_IDS): their items are not
// moved, but their mappings still count when deciding a record is empty.
const SKIP_CHAINS = ['kritikos'];

async function run() {
  const { default: prisma } = await import('../lib/prisma.ts');
  const { planGtinFolds, betterName } = await import('../lib/gtin-fold.ts');

  const [itemGtins, mappings, products, verdicts, aliases] = await Promise.all([
    prisma.$queryRawUnsafe(`SELECT source, chain, chain_itemcode AS code, barcode FROM item_barcodes
                            WHERE chain_itemcode IS NOT NULL AND chain <> ALL ($1::text[])`, SKIP_CHAINS),
    prisma.$queryRawUnsafe(`SELECT supermarket AS chain, chain_itemcode AS code, product_id::text AS "productId", item_name AS "itemName", matched_via AS via
                            FROM chain_product_mappings`),
    prisma.$queryRawUnsafe(`SELECT id::text, name, brand, barcode, merged_into::text AS "mergedIntoId" FROM products`),
    prisma.$queryRawUnsafe(`SELECT chain_a, code_a, chain_b, code_b FROM comparison_verdicts
                            WHERE verdict = 'different' AND code_a IS NOT NULL AND code_b IS NOT NULL`),
    // A Product's other GTINs (merge-barcode-aliases): an item carrying one of
    // them moves onto that Product too.
    prisma.$queryRawUnsafe(`SELECT barcode, product_id::text AS "productId" FROM product_barcodes`),
  ]);
  const differentWith = new Map();
  const judge = (a, b) => differentWith.set(a, (differentWith.get(a) ?? new Set()).add(b));
  for (const v of verdicts) {
    judge(`${v.chain_a}#${v.code_a}`, `${v.chain_b}#${v.code_b}`);
    judge(`${v.chain_b}#${v.code_b}`, `${v.chain_a}#${v.code_a}`);
  }
  // An item whose universal GTINs are all deduced moves too, but its mapping
  // says 'inferred' (barcode-links never reads it as proof) and its wording
  // never renames the GTIN Product.
  const { isUniversalGtin } = await import('../lib/gtin.ts');
  const provenItems = new Set();
  const deducedItems = new Set();
  for (const r of itemGtins) {
    if (!isUniversalGtin(r.barcode)) continue;
    (r.source === 'inferred' ? deducedItems : provenItems).add(`${r.chain}#${r.code}`);
  }
  const viaOf = (f) => (deducedItems.has(`${f.chain}#${f.code}`) && !provenItems.has(`${f.chain}#${f.code}`) ? 'inferred' : 'barcode');
  const movable = mappings.filter((m) => !SKIP_CHAINS.includes(m.chain));
  // Shell detection needs every mapping (a retired chain's too), folding only the live ones.
  const plan = planGtinFolds({ itemGtins, mappings: movable, products, differentWith, aliases, provenItems });
  const allOn = new Map();
  for (const m of mappings) allOn.set(m.productId, (allOn.get(m.productId) ?? 0) + 1);
  const liveOn = new Map();
  for (const m of movable) liveOn.set(m.productId, (liveOn.get(m.productId) ?? 0) + 1);
  const shellInto = new Map(plan.shells.filter((s) => allOn.get(s.id) === liveOn.get(s.id)).map((s) => [s.id, s.into]));

  const byChain = {};
  for (const f of plan.folds) f.via = viaOf(f);
  for (const f of plan.folds) byChain[f.chain] = (byChain[f.chain] || 0) + 1;
  console.log(`🔎 store items to move onto their GTIN's Product: ${plan.folds.length} ${JSON.stringify(byChain)} (${plan.folds.filter((f) => f.via === 'inferred').length} by a deduced barcode); records left empty → folded whole: ${shellInto.size}`);
  console.log(`   held back: ${JSON.stringify(plan.skipped)}`);
  // Old name guesses undone by the item's own barcode (lib/gtin-fold).
  const corrected = plan.folds.filter((f) => f.corrected);
  console.log(`   of the moves, ${corrected.length} correct an old name guess (the item's record carries another barcode)`);
  for (const f of [...corrected].sort(() => Math.random() - 0.5).slice(0, 10)) {
    console.log(`     ✎ ${f.chain} «${f.name}» → «${f.targetName}» (${f.gtin})`);
  }
  for (const f of [...plan.folds].sort(() => Math.random() - 0.5).slice(0, 12)) {
    console.log(`     ${f.chain} «${f.name}» → «${f.targetName}» (${f.gtin}${f.via === 'inferred' ? ', deduced' : ''})`);
  }

  // RECOVER_LOG=<jsonl>: a run that died between chunks under the first
  // version (12-06: Prisma's 5 s transaction limit) had moved items whose
  // emptied records and names were never finished — finish those first.
  const recovered = process.env.RECOVER_LOG
    ? fs.readFileSync(process.env.RECOVER_LOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.chain && l.from && l.to)
    : [];
  const todo = plan.folds.slice(0, LIMIT);
  if (DRY_RUN || (todo.length === 0 && recovered.length === 0)) {
    console.log(`🏁 fold done${DRY_RUN ? ' (DRY_RUN — nothing written)' : ' (nothing to move)'}`);
    await prisma.$disconnect();
    return;
  }

  // A GTIN Product named in capitals takes a store's normal wording (lib/gtin-fold betterName).
  // Wordings only from items PROVEN to be this product (its barcode): a name
  // match on the record may be another size (12-06: a 300g croissant on a 105g one).
  const nameOf = new Map(products.map((p) => [p.id, p.name]));
  const brandOf = new Map(products.map((p) => [p.id, p.brand]));
  const wordingsOn = new Map();
  for (const m of mappings) if (m.itemName && m.via === 'barcode') wordingsOn.set(m.productId, [...(wordingsOn.get(m.productId) ?? []), { chain: m.chain, name: m.itemName }]);

  const V = `unnest($1::text[], $2::text[], $3::uuid[], $4::uuid[]) AS v(chain, code, from_id, to_id)`;
  const S = `unnest($1::uuid[], $2::uuid[]) AS v(shell, into_id)`;
  const tally = { moved: 0, shells: 0, renamed: 0 };
  const shown = [];

  // One chunk is complete in itself — its items moved, the records it empties
  // folded, the names fixed — in ONE transaction, so a run that stops between
  // chunks leaves nothing half-done and the next night simply goes on.
  async function applyChunk(rows, move) {
    const log = [];
    const renamedNow = [];
    let shellCount = 0;
    await prisma.$transaction(async (tx) => {
      if (move) {
        const args = [rows.map((f) => f.chain), rows.map((f) => f.code), rows.map((f) => f.from), rows.map((f) => f.to)];
        await tx.$executeRawUnsafe(`UPDATE chain_product_mappings m SET product_id = v.to_id, matched_via = v.via, verified_at = CURRENT_TIMESTAMP
          FROM unnest($1::text[], $2::text[], $3::uuid[], $4::uuid[], $5::text[]) AS v(chain, code, from_id, to_id, via)
          WHERE m.supermarket = v.chain AND m.chain_itemcode = v.code AND m.product_id = v.from_id`, ...args, rows.map((f) => f.via ?? 'barcode'));
        await tx.$executeRawUnsafe(`UPDATE discounts d SET product_id = v.to_id
          FROM ${V} WHERE d.supermarket = v.chain AND d.chain_itemcode = v.code AND d.product_id = v.from_id`, ...args);
        await tx.$executeRawUnsafe(`UPDATE price_snapshots s SET product_id = v.to_id
          FROM ${V} WHERE s.product_id = v.from_id AND s.supermarket = v.chain AND s.chain_itemcode = v.code`, ...args);
        await tx.$executeRawUnsafe(`UPDATE product_watches w SET product_id = v.to_id
          FROM ${V} WHERE w.chain = v.chain AND w.chain_itemcode = v.code`, ...args);
        await tx.$executeRawUnsafe(`UPDATE match_cache c SET product_id = v.to_id
          FROM ${V} WHERE c.product_id = v.from_id AND c.supermarket = v.chain`, ...args);
        for (const f of rows) log.push({ ...f, at: new Date().toISOString() });
      }
      // Records with no store item left, checked in the database (a record
      // whose items span two chunks is folded by the chunk that empties it).
      // A record with a universal GTIN of its own is never folded whole: it is
      // another product an item left after a name guess was corrected.
      const emptied = (await tx.$queryRawUnsafe(`SELECT p.id::text, p.barcode FROM products p WHERE p.id = ANY ($1::uuid[]) AND p.merged_into IS NULL
          AND NOT EXISTS (SELECT 1 FROM chain_product_mappings m WHERE m.product_id = p.id)`, [...new Set(rows.map((f) => f.from))]))
        .filter((r) => !isUniversalGtin(r.barcode));
      if (emptied.length) {
        const firstTarget = new Map();
        for (const f of rows) if (!firstTarget.has(f.from)) firstTarget.set(f.from, f.to);
        const shells = emptied.map((r) => ({ id: r.id, into: shellInto.get(r.id) ?? firstTarget.get(r.id) }));
        const args = [shells.map((x) => x.id), shells.map((x) => x.into)];
        await tx.$executeRawUnsafe(`UPDATE discounts d SET product_id = v.into_id FROM ${S} WHERE d.product_id = v.shell`, ...args);
        await tx.$executeRawUnsafe(`UPDATE price_snapshots s SET product_id = v.into_id FROM ${S} WHERE s.product_id = v.shell`, ...args);
        await tx.$executeRawUnsafe(`UPDATE match_cache c SET product_id = v.into_id FROM ${S} WHERE c.product_id = v.shell`, ...args);
        await tx.$executeRawUnsafe(`UPDATE pending_matches q SET suggested_product_id = v.into_id FROM ${S} WHERE q.suggested_product_id = v.shell`, ...args);
        await tx.$executeRawUnsafe(`UPDATE product_watches w SET product_id = v.into_id FROM ${S} WHERE w.product_id = v.shell`, ...args);
        // The GTIN Product keeps its own picture/brand/size; the record only fills gaps.
        await tx.$executeRawUnsafe(`UPDATE products t SET image_url = COALESCE(t.image_url, s.image_url), brand = COALESCE(t.brand, s.brand),
            unit_info = COALESCE(t.unit_info, s.unit_info)
          FROM ${S} JOIN products s ON s.id = v.shell WHERE t.id = v.into_id`, ...args);
        await tx.$executeRawUnsafe(`UPDATE products p SET merged_into = v.into_id FROM ${S} WHERE p.id = v.shell`, ...args);
        for (const x of shells) log.push({ shell: x.id, into: x.into, at: new Date().toISOString() });
        shellCount = shells.length;
      }
      const renames = [];
      for (const id of new Set(rows.map((f) => f.to))) {
        const candidates = [...(wordingsOn.get(id) ?? []), ...rows.filter((f) => f.to === id && f.via !== 'inferred').map((f) => ({ chain: f.chain, name: f.name }))];
        const name = betterName(nameOf.get(id) ?? '', candidates, brandOf.get(id));
        if (name) renames.push({ id, from: nameOf.get(id), name });
      }
      if (renames.length) {
        await tx.$executeRawUnsafe(`UPDATE products p SET name = v.name FROM unnest($1::uuid[], $2::text[], $3::text[]) AS v(id, old, name)
          WHERE p.id = v.id AND p.name = v.old`, renames.map((r) => r.id), renames.map((r) => r.from), renames.map((r) => r.name));
        for (const r of renames) log.push({ renamed: r.id, from: r.from, to: r.name });
        renamedNow.push(...renames);
      }
    }, { timeout: 120_000, maxWait: 30_000 });
    // Committed: only now count, remember and log it.
    if (move) tally.moved += rows.length;
    tally.shells += shellCount;
    tally.renamed += renamedNow.length;
    for (const r of renamedNow) { nameOf.set(r.id, r.name); if (shown.length < 5) shown.push(r); }
    if (LOG_FILE && log.length) fs.appendFileSync(LOG_FILE, log.map((l) => JSON.stringify(l)).join('\n') + '\n');
  }

  for (let i = 0; i < recovered.length; i += CHUNK) await applyChunk(recovered.slice(i, i + CHUNK), false);
  if (recovered.length) console.log(`   recovered ${recovered.length} earlier moves: ${tally.shells} emptied records folded, ${tally.renamed} names`);
  for (let i = 0; i < todo.length; i += CHUNK) await applyChunk(todo.slice(i, i + CHUNK), true);
  for (const r of shown) console.log(`     name: «${r.from}» → «${r.name}»`);
  console.log(`   moved ${tally.moved} store items; folded ${tally.shells} emptied records; ${tally.renamed} capital-letter names replaced${LOG_FILE ? ` (log: ${LOG_FILE})` : ''}`);

  const { revalidateSite } = await import('./lib/revalidate-site.mjs');
  await revalidateSite('fold-onto-gtin');
  console.log('🏁 fold done');
  await prisma.$disconnect();
}

run().catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
