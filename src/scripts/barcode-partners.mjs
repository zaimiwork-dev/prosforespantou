// Pairs for the judge that can give a barcode-less store item its GTIN
// (2026-12-06, owner: «we need to find the barcodes somehow»). For every live
// offer of Σκλαβενίτης / Market In / Discount Markt / Lidl whose item has no
// universal GTIN (proven or deduced): its closest look-alikes among items of
// other stores whose own GTIN is PROVEN (lib/barcode-inference
// partnerCandidates). Pairs never judged are written in the links-meta format
// that verify-comparisons already reads; a 'same' verdict there becomes a
// deduced barcode in the next barcodes-from-verdicts run (and is a link the
// comparison readers follow).
//
//   DRY_RUN=1 node src/scripts/barcode-partners.mjs                  # counts + samples
//   OUT=/tmp/barcode-partners.json node src/scripts/barcode-partners.mjs
//   LINKS_META=/tmp/barcode-partners.json LIMIT=600 node src/scripts/verify-comparisons.mjs
//
// Nightly in the resolvers job, before inferred_barcodes, so tonight's
// verdicts become tonight's barcodes.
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
  const { partnerCandidates, INFER_CHAINS } = await import('../lib/barcode-inference.ts');
  const { isUniversalGtin } = await import('../lib/gtin.ts');
  const { pairKeyOf } = await import('../lib/comparison-verdict.ts');
  // 12-07: the nightly run died on «statement timeout» while the database was
  // busy (a fold ran at the same time) — a busy minute is retried, not fatal.
  const { withDbRetry } = await import('./lib/ingest-offers.mjs');

  const [offers, barcodeRows, verdictKeys] = await Promise.all([
    withDbRetry('partner offers', () => prisma.$queryRawUnsafe(`SELECT d.supermarket AS chain, d.chain_itemcode AS code, COALESCE(m.item_name, d.product_name) AS name,
                                   p.brand, MAX(COALESCE(d.hot_score, 0))::float AS priority
                            FROM discounts d JOIN products p ON p.id = d.product_id
                            LEFT JOIN chain_product_mappings m ON m.supermarket = d.supermarket AND m.chain_itemcode = d.chain_itemcode
                            WHERE d.is_active AND d.chain_itemcode IS NOT NULL AND d.supermarket = ANY ($1::text[])
                            GROUP BY 1, 2, 3, 4`, INFER_CHAINS)),
    withDbRetry('partner barcodes', () => prisma.$queryRawUnsafe(`SELECT b.source, b.chain, b.chain_itemcode AS code, b.barcode, COALESCE(m.item_name, b.name) AS name, p.brand
                            FROM item_barcodes b
                            LEFT JOIN chain_product_mappings m ON m.supermarket = b.chain AND m.chain_itemcode = b.chain_itemcode
                            LEFT JOIN products p ON p.id = m.product_id
                            WHERE b.chain_itemcode IS NOT NULL AND b.chain <> 'kritikos'`)),
    withDbRetry('partner verdicts', () => prisma.$queryRawUnsafe(`SELECT pair_key AS "pairKey" FROM comparison_verdicts`)),
  ]);
  // Every universal GTIN an item carries, proven or deduced.
  const gtinsOf = new Map();
  const add = (k, g) => gtinsOf.set(k, (gtinsOf.get(k) ?? new Set()).add(g));
  for (const r of barcodeRows) if (isUniversalGtin(r.barcode)) add(`${r.chain}#${r.code}`, r.barcode);
  // An item at one of the four stores appears once (several offers → highest priority).
  const itemsByKey = new Map();
  for (const o of offers) {
    const k = `${o.chain}#${o.code}`;
    if (gtinsOf.has(k) || !o.name) continue;
    const prev = itemsByKey.get(k);
    if (!prev || o.priority > prev.priority) itemsByKey.set(k, { chain: o.chain, code: o.code, name: o.name, brand: o.brand, priority: o.priority });
  }
  // Partners: proven rows only, and only items with exactly ONE universal GTIN.
  const provenOf = new Map();
  for (const r of barcodeRows) {
    if (r.source === 'inferred' || !isUniversalGtin(r.barcode) || INFER_CHAINS.includes(r.chain)) continue;
    const k = `${r.chain}#${r.code}`;
    const e = provenOf.get(k) ?? { chain: r.chain, code: r.code, name: r.name, brand: r.brand, gtins: new Set() };
    e.gtins.add(r.barcode);
    provenOf.set(k, e);
  }
  const anchors = [...provenOf.values()].filter((a) => a.gtins.size === 1 && a.name).map((a) => ({ ...a, gtin: [...a.gtins][0] }));

  const items = [...itemsByKey.values()];
  const candidates = partnerCandidates({ items, anchors, perItem: 2 });
  const judged = new Set(verdictKeys.map((r) => r.pairKey));
  const meta = {};
  let already = 0;
  for (const c of candidates) {
    const a = { chain: c.item.chain, code: c.item.code, name: c.item.name, brand: c.item.brand ?? null };
    const b = { chain: c.anchor.chain, code: c.anchor.code, name: c.anchor.name, brand: c.anchor.brand ?? null };
    const id = pairKeyOf(a, b);
    if (judged.has(id)) { already++; continue; }
    meta[id] = { a, b, score: +c.score.toFixed(3), priority: c.item.priority ?? 0 };
  }
  const ids = Object.keys(meta);
  const perChain = {};
  for (const id of ids) perChain[meta[id].a.chain] = (perChain[meta[id].a.chain] || 0) + 1;
  const withCandidate = new Set(candidates.map((c) => `${c.item.chain}#${c.item.code}`)).size;
  console.log(`🔎 barcode-less live items: ${items.length}; proven partners to compare with: ${anchors.length}`);
  console.log(`   items with a look-alike: ${withCandidate}; pairs: ${candidates.length} (${already} already judged) → ${ids.length} for the judge ${JSON.stringify(perChain)}`);
  for (const id of ids.sort(() => Math.random() - 0.5).slice(0, 12)) {
    const m = meta[id];
    console.log(`     ${m.score} ${m.a.chain} «${m.a.name}» ~ ${m.b.chain} «${m.b.name}»`);
  }
  if (OUT && !DRY_RUN) {
    fs.writeFileSync(OUT, JSON.stringify(meta));
    console.log(`🏁 written to ${OUT}`);
  } else {
    console.log('🏁 barcode partners done (DRY_RUN — nothing written)');
  }
  await prisma.$disconnect();
}

run().catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
