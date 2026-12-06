// One Product per universal GTIN (owner 2026-12-06: «we need a universal one so
// we can make a good comparison … products are not all over the place»).
// Nightly in the resolvers job, after barcode_links; also by hand.
//
//   DRY_RUN=1 node src/scripts/fold-onto-gtin.mjs     # plan + samples, writes nothing
//   LIMIT=50 node src/scripts/fold-onto-gtin.mjs      # apply the first 50 folds only
//   LOG_FILE=folds.jsonl node src/scripts/fold-onto-gtin.mjs
//
// lib/gtin-fold decides: a store item whose own universal GTIN is known but
// which hangs from another Product record moves onto the GTIN's Product. Moved
// with the item, scoped to that store + item code: its mapping (matched_via
// 'barcode'), its offers, its price history, its watchers, this store's name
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
const CHUNK = 200;
// Retired chains (lib/constants RETIRED_SUPERMARKET_IDS): their items are not
// moved, but their mappings still count when deciding a record is empty.
const SKIP_CHAINS = ['kritikos'];

async function run() {
  const { default: prisma } = await import('../lib/prisma.ts');
  const { planGtinFolds, betterName } = await import('../lib/gtin-fold.ts');

  const [itemGtins, mappings, products, verdicts] = await Promise.all([
    prisma.$queryRawUnsafe(`SELECT chain, chain_itemcode AS code, barcode FROM item_barcodes
                            WHERE chain_itemcode IS NOT NULL AND chain <> ALL ($1::text[])`, SKIP_CHAINS),
    prisma.$queryRawUnsafe(`SELECT supermarket AS chain, chain_itemcode AS code, product_id::text AS "productId", item_name AS "itemName"
                            FROM chain_product_mappings`),
    prisma.$queryRawUnsafe(`SELECT id::text, name, barcode, merged_into::text AS "mergedIntoId" FROM products`),
    prisma.$queryRawUnsafe(`SELECT chain_a, code_a, chain_b, code_b FROM comparison_verdicts
                            WHERE verdict = 'different' AND code_a IS NOT NULL AND code_b IS NOT NULL`),
  ]);
  const differentWith = new Map();
  const judge = (a, b) => differentWith.set(a, (differentWith.get(a) ?? new Set()).add(b));
  for (const v of verdicts) {
    judge(`${v.chain_a}#${v.code_a}`, `${v.chain_b}#${v.code_b}`);
    judge(`${v.chain_b}#${v.code_b}`, `${v.chain_a}#${v.code_a}`);
  }
  const movable = mappings.filter((m) => !SKIP_CHAINS.includes(m.chain));
  // Shell detection needs every mapping (a retired chain's too), folding only the live ones.
  const plan = planGtinFolds({ itemGtins, mappings: movable, products, differentWith });
  const allOn = new Map();
  for (const m of mappings) allOn.set(m.productId, (allOn.get(m.productId) ?? 0) + 1);
  const liveOn = new Map();
  for (const m of movable) liveOn.set(m.productId, (liveOn.get(m.productId) ?? 0) + 1);
  const shellInto = new Map(plan.shells.filter((s) => allOn.get(s.id) === liveOn.get(s.id)).map((s) => [s.id, s.into]));

  const byChain = {};
  for (const f of plan.folds) byChain[f.chain] = (byChain[f.chain] || 0) + 1;
  console.log(`🔎 store items to move onto their GTIN's Product: ${plan.folds.length} ${JSON.stringify(byChain)}; records left empty → folded whole: ${shellInto.size}`);
  console.log(`   held back: ${JSON.stringify(plan.skipped)}`);
  for (const f of [...plan.folds].sort(() => Math.random() - 0.5).slice(0, 12)) {
    console.log(`     ${f.chain} «${f.name}» → «${f.targetName}» (${f.gtin})`);
  }

  const todo = plan.folds.slice(0, LIMIT);
  if (DRY_RUN || todo.length === 0) {
    console.log(`🏁 fold done${DRY_RUN ? ' (DRY_RUN — nothing written)' : ' (nothing to move)'}`);
    await prisma.$disconnect();
    return;
  }

  const cols = (rows) => [rows.map((f) => f.chain), rows.map((f) => f.code), rows.map((f) => f.from), rows.map((f) => f.to)];
  const V = `unnest($1::text[], $2::text[], $3::uuid[], $4::uuid[]) AS v(chain, code, from_id, to_id)`;
  let moved = 0;
  for (let i = 0; i < todo.length; i += CHUNK) {
    const rows = todo.slice(i, i + CHUNK);
    const args = cols(rows);
    await prisma.$transaction([
      prisma.$executeRawUnsafe(`UPDATE chain_product_mappings m SET product_id = v.to_id, matched_via = 'barcode', verified_at = CURRENT_TIMESTAMP
        FROM ${V} WHERE m.supermarket = v.chain AND m.chain_itemcode = v.code AND m.product_id = v.from_id`, ...args),
      prisma.$executeRawUnsafe(`UPDATE discounts d SET product_id = v.to_id
        FROM ${V} WHERE d.supermarket = v.chain AND d.chain_itemcode = v.code AND d.product_id = v.from_id`, ...args),
      prisma.$executeRawUnsafe(`UPDATE price_snapshots s SET product_id = v.to_id
        FROM ${V} WHERE s.product_id = v.from_id AND s.supermarket = v.chain AND s.chain_itemcode = v.code`, ...args),
      prisma.$executeRawUnsafe(`UPDATE product_watches w SET product_id = v.to_id
        FROM ${V} WHERE w.chain = v.chain AND w.chain_itemcode = v.code`, ...args),
      prisma.$executeRawUnsafe(`UPDATE match_cache c SET product_id = v.to_id
        FROM ${V} WHERE c.product_id = v.from_id AND c.supermarket = v.chain`, ...args),
    ]);
    moved += rows.length;
    if (LOG_FILE) fs.appendFileSync(LOG_FILE, rows.map((f) => JSON.stringify({ ...f, at: new Date().toISOString() })).join('\n') + '\n');
  }

  // Records with no store item left (checked in the database, so a LIMIT run
  // folds only what it actually emptied).
  const fromIds = [...new Set(todo.map((f) => f.from))];
  const emptied = await prisma.$queryRawUnsafe(`SELECT p.id::text FROM products p WHERE p.id = ANY ($1::uuid[]) AND p.merged_into IS NULL
      AND NOT EXISTS (SELECT 1 FROM chain_product_mappings m WHERE m.product_id = p.id)`, fromIds);
  const firstTarget = new Map();
  for (const f of todo) if (!firstTarget.has(f.from)) firstTarget.set(f.from, f.to);
  const shells = emptied.map((r) => ({ id: r.id, into: shellInto.get(r.id) ?? firstTarget.get(r.id) }));
  for (let i = 0; i < shells.length; i += CHUNK) {
    const rows = shells.slice(i, i + CHUNK);
    const args = [rows.map((s) => s.id), rows.map((s) => s.into)];
    const S = `unnest($1::uuid[], $2::uuid[]) AS v(shell, into_id)`;
    await prisma.$transaction([
      prisma.$executeRawUnsafe(`UPDATE discounts d SET product_id = v.into_id FROM ${S} WHERE d.product_id = v.shell`, ...args),
      prisma.$executeRawUnsafe(`UPDATE price_snapshots s SET product_id = v.into_id FROM ${S} WHERE s.product_id = v.shell`, ...args),
      prisma.$executeRawUnsafe(`UPDATE match_cache c SET product_id = v.into_id FROM ${S} WHERE c.product_id = v.shell`, ...args),
      prisma.$executeRawUnsafe(`UPDATE pending_matches q SET suggested_product_id = v.into_id FROM ${S} WHERE q.suggested_product_id = v.shell`, ...args),
      prisma.$executeRawUnsafe(`UPDATE product_watches w SET product_id = v.into_id FROM ${S} WHERE w.product_id = v.shell`, ...args),
      // The GTIN Product keeps its own picture/brand/size; the record only fills gaps.
      prisma.$executeRawUnsafe(`UPDATE products t SET image_url = COALESCE(t.image_url, s.image_url), brand = COALESCE(t.brand, s.brand),
          unit_info = COALESCE(t.unit_info, s.unit_info)
        FROM ${S} JOIN products s ON s.id = v.shell WHERE t.id = v.into_id`, ...args),
      prisma.$executeRawUnsafe(`UPDATE products p SET merged_into = v.into_id FROM ${S} WHERE p.id = v.shell`, ...args),
    ]);
    if (LOG_FILE) fs.appendFileSync(LOG_FILE, rows.map((s) => JSON.stringify({ shell: s.id, into: s.into, at: new Date().toISOString() })).join('\n') + '\n');
  }
  // A GTIN Product named in capitals takes a store's normal wording (lib/gtin-fold betterName).
  const nameOf = new Map(products.map((p) => [p.id, p.name]));
  const wordings = new Map();
  const addWording = (id, chain, name) => { if (name) wordings.set(id, [...(wordings.get(id) ?? []), { chain, name }]); };
  const targets = new Set(todo.map((f) => f.to));
  for (const m of mappings) if (targets.has(m.productId)) addWording(m.productId, m.chain, m.itemName);
  for (const f of todo) addWording(f.to, f.chain, f.name);
  const renames = [];
  for (const id of targets) {
    const name = betterName(nameOf.get(id) ?? '', wordings.get(id) ?? []);
    if (name) renames.push({ id, from: nameOf.get(id), name });
  }
  for (let i = 0; i < renames.length; i += CHUNK) {
    const rows = renames.slice(i, i + CHUNK);
    await prisma.$executeRawUnsafe(`UPDATE products p SET name = v.name FROM unnest($1::uuid[], $2::text[], $3::text[]) AS v(id, old, name)
      WHERE p.id = v.id AND p.name = v.old`, rows.map((r) => r.id), rows.map((r) => r.from), rows.map((r) => r.name));
    if (LOG_FILE) fs.appendFileSync(LOG_FILE, rows.map((r) => JSON.stringify({ renamed: r.id, from: r.from, to: r.name })).join('\n') + '\n');
  }
  for (const r of renames.slice(0, 5)) console.log(`     name: «${r.from}» → «${r.name}»`);
  console.log(`   moved ${moved} store items; folded ${shells.length} emptied records; ${renames.length} capital-letter names replaced${LOG_FILE ? ` (log: ${LOG_FILE})` : ''}`);

  const { revalidateSite } = await import('./lib/revalidate-site.mjs');
  await revalidateSite('fold-onto-gtin');
  console.log('🏁 fold done');
  await prisma.$disconnect();
}

run().catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
