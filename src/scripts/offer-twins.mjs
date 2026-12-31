// The offers nobody compares yet: is the same thing sold at another store?
// (2026-12-31; why and the rules: lib/twin-candidates.ts)
//
// Every live offer a shopper can see that has no comparison is held against
// everything the other stores sell today. A look-alike never judged before is
// written in the links-meta format scripts/verify-comparisons.mjs reads; its
// 'same' is the link the comparison follows. This script decides nothing and
// writes nothing to the database.
//
//   DRY_RUN=1 node src/scripts/offer-twins.mjs                  # counts + samples
//   OUT=/tmp/offer-twins.json node src/scripts/offer-twins.mjs
//   LINKS_META=/tmp/offer-twins.json LIMIT=150 node src/scripts/verify-comparisons.mjs
//
// Nightly in the resolvers job, after the other pairs were judged (it gets what
// is left of the AI's day) and before link-truth, which checks every new link.
//
// dotenv first (ESM hoist trap).
import dotenv from 'dotenv';
import fs from 'node:fs';

dotenv.config({ path: '.env.local' });
dotenv.config();

const DRY_RUN = process.env.DRY_RUN === '1';
const OUT = process.env.OUT || null;

async function run() {
  if (!DRY_RUN && !OUT) throw new Error('OUT is required (or DRY_RUN=1)');
  const { default: prisma } = await import('../lib/prisma.ts');
  const { twinCandidates } = await import('../lib/twin-candidates.ts');
  const { pairKeyOf } = await import('../lib/comparison-verdict.ts');
  const { RETIRED_SUPERMARKET_IDS } = await import('../lib/constants.js');
  const { SHELF_FEED_MAX_AGE_DAYS } = await import('../lib/feed-freshness.ts');
  const { publiclyVisible } = await import('./lib/comparison-marks.mjs');
  const { withDbRetry } = await import('./lib/ingest-offers.mjs');
  const retired = [...RETIRED_SUPERMARKET_IDS];

  const [offers, shelf, judgedRows] = await Promise.all([
    withDbRetry('twin offers', () => prisma.$queryRawUnsafe(`
      SELECT d.supermarket, d.chain_itemcode AS code, COALESCE(NULLIF(m.item_name, ''), d.product_name) AS name, p.brand, p.barcode,
             d.product_id::text AS "productId", d.original_price AS "originalPrice", d.description,
             COALESCE(d.comparison_count, 0) AS compared, COALESCE(d.hot_score, 0)::float AS priority
      FROM discounts d JOIN products p ON p.id = d.product_id
      LEFT JOIN chain_product_mappings m ON m.supermarket = d.supermarket AND m.chain_itemcode = d.chain_itemcode
      WHERE d.is_active AND d.valid_until > now() AND d.chain_itemcode IS NOT NULL AND d.supermarket <> ALL ($1::text[])`, retired)),
    // What the stores sell without an offer, as fresh as the comparison asks for.
    withDbRetry('twin shelf', () => prisma.$queryRawUnsafe(`
      SELECT m.supermarket, m.chain_itemcode AS code, COALESCE(NULLIF(m.item_name, ''), p.name) AS name, p.brand, p.barcode, p.id::text AS "productId"
      FROM chain_product_mappings m JOIN products p ON p.id = m.product_id AND p.merged_into IS NULL
      WHERE m.supermarket <> ALL ($1::text[])
        AND EXISTS (SELECT 1 FROM price_snapshots s WHERE s.product_id = m.product_id AND s.supermarket = m.supermarket AND s.kind = 'normal'
                      AND COALESCE(s.last_seen_at, s.recorded_at) > now() - make_interval(days => $2::int))`, retired, SHELF_FEED_MAX_AGE_DAYS)),
    withDbRetry('twin verdicts', () => prisma.$queryRawUnsafe('SELECT pair_key AS key FROM comparison_verdicts')),
  ]);
  await prisma.$disconnect();

  const itemOf = (r) => ({ chain: r.supermarket, code: r.code, name: r.name, brand: r.brand, productId: r.productId, barcode: r.barcode, priority: r.priority ?? 0 });
  const others = new Map(); // chain#code → item (an offer's row wins: it is what shoppers see)
  for (const r of [...shelf, ...offers.filter(publiclyVisible)]) if (r.name) others.set(`${r.supermarket}#${r.code}`, itemOf(r));
  const wanted = new Map();
  for (const r of offers) {
    // Lidl's own goods are sold nowhere else.
    if (r.compared > 0 || !r.name || r.supermarket === 'lidl' || !publiclyVisible(r)) continue;
    const k = `${r.supermarket}#${r.code}`;
    if ((wanted.get(k)?.priority ?? -1) < r.priority) wanted.set(k, itemOf(r));
  }

  const judged = new Set(judgedRows.map((r) => r.key));
  const pairs = twinCandidates({ wanted: [...wanted.values()], others: [...others.values()], skip: (a, b) => judged.has(pairKeyOf(a, b)) });
  const meta = {};
  for (const { a, b, score } of pairs) {
    const id = pairKeyOf(a, b);
    const side = (x) => ({ chain: x.chain, code: x.code, name: x.name, brand: x.brand ?? null });
    meta[id] ??= { a: side(a), b: side(b), score: +score.toFixed(3), priority: Math.max(a.priority ?? 0, others.get(`${b.chain}#${b.code}`)?.priority ?? 0) };
  }

  const ids = Object.keys(meta);
  const perStore = {};
  for (const id of ids) perStore[meta[id].a.chain] = (perStore[meta[id].a.chain] ?? 0) + 1;
  console.log(`👯 offers without a comparison: ${wanted.size}; items to hold them against: ${others.size}`);
  console.log(`   look-alikes never judged: ${ids.length} ${JSON.stringify(perStore)}`);
  for (const id of ids.sort((x, y) => meta[y].priority - meta[x].priority).slice(0, 12)) {
    console.log(`     ${meta[id].score} ${meta[id].a.chain} «${meta[id].a.name}» ~ ${meta[id].b.chain} «${meta[id].b.name}»`);
  }
  if (OUT && !DRY_RUN) fs.writeFileSync(OUT, JSON.stringify(meta));
  console.log(DRY_RUN ? '🏁 offer twins done (DRY_RUN — nothing written)' : `🏁 written to ${OUT}`);
}

run().catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
