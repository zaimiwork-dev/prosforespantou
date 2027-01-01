// Nightly: switch off the «same product» links the stores' own barcodes, or a
// careful reading, contradict (2026-12-23, rules in lib/link-truth). Links form
// groups (lib/item-links), so one wrong link compares two products at every
// store: Barilla with Misko, white eggs with organic ones.
//
//   node src/scripts/link-truth.mjs            (dry run: prints, writes nothing)
//   APPLY=1 node src/scripts/link-truth.mjs
//   OUT=file.json                              also save what would change
//
// A cut link becomes 'different' with model 'link-truth', and its reason keeps
// what it was before. Every run works the whole thing out again, earlier cuts
// included, so a cut whose reason is gone comes back by itself.
//
// Safety: more than MAX_CHANGES in one run means the barcodes or the names went
// wrong (a broken catalogue run), not the links — nothing is written and the
// step fails, so a person looks.
//
// dotenv first (ESM hoist trap).
import fs from 'node:fs';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

const APPLY = process.env.APPLY === '1';
const MAX_CHANGES = Number(process.env.MAX_CHANGES ?? 250);

const { default: prisma } = await import('../lib/prisma.ts');
const { beforeCut, contradictedLinks, CUT_MODEL, cutReason, MAKER_FIRST, usableBarcodes, WALL_MODELS } = await import('../lib/link-truth.ts');

try {
  const walls = [...WALL_MODELS];
  const USED = `code_a IS NOT NULL AND code_b IS NOT NULL AND chain_a <> chain_b
    AND (verdict = 'same' OR model = '${CUT_MODEL}' OR (verdict = 'different' AND model = ANY ($1::text[])))`;
  // Only the items that sit in a link: this runs every night on a small plan.
  const ITEMS = `WITH used AS (SELECT * FROM comparison_verdicts WHERE ${USED}),
    items AS (SELECT chain, code, min(name) AS name FROM (
      SELECT chain_a AS chain, code_a AS code, name_a AS name FROM used UNION ALL SELECT chain_b, code_b, name_b FROM used) s GROUP BY 1, 2)`;
  const LISTED = `SELECT supermarket AS chain, chain_itemcode AS code FROM discounts WHERE is_active AND valid_until > now()
        UNION SELECT supermarket, chain_itemcode FROM price_snapshots WHERE kind = 'normal' AND last_seen_at > now() - interval '10 days'`;
  const [rows, items, barcodes, twins] = await Promise.all([
    prisma.$queryRawUnsafe(`SELECT pair_key AS key, chain_a || '#' || code_a AS a, chain_b || '#' || code_b AS b, verdict, model,
        CASE WHEN model = '${CUT_MODEL}' THEN reason END AS reason FROM comparison_verdicts WHERE ${USED}`, walls),
    // The store's own name today, else the one judged. Not its product's: an item no
    // catalogue lists any more may sit on a wrong guess.
    prisma.$queryRawUnsafe(`${ITEMS} SELECT i.chain || '#' || i.code AS item, COALESCE(NULLIF(m.item_name, ''), NULLIF(i.name, ''), p.name) AS name,
        p.brand, p.supermarket AS home, CASE WHEN m.matched_via = 'barcode' THEN p.barcode END AS barcode, l.code IS NOT NULL AS listed
      FROM items i LEFT JOIN chain_product_mappings m ON m.supermarket = i.chain AND m.chain_itemcode = i.code LEFT JOIN products p ON p.id = m.product_id
      LEFT JOIN (${LISTED}) l ON l.chain = i.chain AND l.code = i.code`, walls),
    // A deduced barcode ('inferred') came FROM these links: never proof.
    prisma.$queryRawUnsafe(`${ITEMS} SELECT DISTINCT i.chain || '#' || i.code AS item, b.barcode
      FROM items i JOIN item_barcodes b ON b.chain = i.chain AND b.chain_itemcode = i.code WHERE b.source <> 'inferred'`, walls),
    // Names a store uses for two of the items it lists today (rule 8). A code we
    // made from a printed name (abl-…, dm-…) is no second item.
    prisma.$queryRawUnsafe(`SELECT array_agg(m.supermarket || '#' || m.chain_itemcode) AS items
      FROM chain_product_mappings m JOIN (${LISTED}) l ON l.chain = m.supermarket AND l.code = m.chain_itemcode
      WHERE m.item_name <> '' AND m.chain_itemcode !~ '^[a-z]+-'
      GROUP BY m.supermarket, lower(regexp_replace(m.item_name, '\\s+', ' ', 'g')) HAVING count(*) > 1`),
  ]);
  const namesakes = new Map(twins.flatMap(({ items: same }) => same.map((item) => [item, same.filter((x) => x !== item)])));
  const nameOf = new Map(items.map((i) => [i.item, i.name]));
  // A record made from a MAKER_FIRST store's own item only repeats that store.
  const brandOf = new Map(items.filter((i) => i.brand && !MAKER_FIRST.has(i.home)).map((i) => [i.item, i.brand]));
  const barcodesOf = usableBarcodes([...barcodes, ...items.filter((i) => i.barcode)]);

  const links = [];
  const cutBefore = new Map(); // pair → the link it was
  for (const r of rows) {
    const was = r.model === CUT_MODEL ? beforeCut(r.reason) : null;
    if (was) cutBefore.set(r.key, { ...r, was });
    if (was || r.verdict === 'same') links.push({ pairKey: r.key, a: r.a, b: r.b, model: was?.model ?? r.model });
  }
  const apart = rows.filter((r) => r.verdict === 'different' && WALL_MODELS.has(r.model)).map((r) => [r.a, r.b]);
  const listed = new Set(items.filter((i) => i.listed).map((i) => i.item));
  const cuts = contradictedLinks({ links, apart, barcodesOf, nameOf: (item) => nameOf.get(item), brandOf: (item) => brandOf.get(item), listed: (item) => listed.has(item), namesakes: (item) => namesakes.get(item) ?? [] });

  const rowOf = new Map(rows.map((r) => [r.key, r]));
  const cutKeys = new Set(cuts.map((c) => c.pairKey));
  const fresh = cuts.filter((c) => !cutBefore.has(c.pairKey));
  const back = [...cutBefore.values()].filter((r) => !cutKeys.has(r.key));
  const why = {};
  for (const c of cuts) why[c.why] = (why[c.why] ?? 0) + 1;
  console.log(`🔗 link truth: ${links.length} links, ${barcodesOf.size} items with a barcode, ${apart.length} pairs read as different`);
  console.log(`   contradicted: ${cuts.length} ${JSON.stringify(why)}; new ${fresh.length}, already off ${cuts.length - fresh.length}, back on ${back.length}`);
  const show = (r) => `${r.a} «${nameOf.get(r.a)}» | ${r.b} «${nameOf.get(r.b)}»`;
  for (const c of fresh.slice(0, 40)) console.log(`   - ${c.why} (${rowOf.get(c.pairKey).model}): ${show(rowOf.get(c.pairKey))}`);
  for (const r of back.slice(0, 20)) console.log(`   + back (${r.was.model}): ${show(r)}`);

  if (process.env.OUT) {
    fs.writeFileSync(process.env.OUT, JSON.stringify({ off: fresh.map((c) => ({ ...rowOf.get(c.pairKey), why: c.why })), on: back }));
  }

  if (fresh.length + back.length > MAX_CHANGES) {
    console.error(`❌ ${fresh.length + back.length} > ${MAX_CHANGES} changes: too many at once — the barcodes or names probably went wrong, not the links. Nothing written.`);
    process.exitCode = 1;
  } else if (!APPLY) {
    console.log('   (dry run — APPLY=1 to write)');
  } else if (fresh.length + back.length > 0) {
    // The reasons are read only for the links about to be cut.
    const reasons = new Map((await prisma.$queryRawUnsafe(
      'SELECT pair_key AS key, reason FROM comparison_verdicts WHERE pair_key = ANY ($1::text[])', fresh.map((c) => c.pairKey))).map((r) => [r.key, r.reason]));
    // `was` in the WHERE: a row someone changed in the meantime is left alone.
    const [off, on] = await prisma.$transaction([
      prisma.$executeRawUnsafe(
        `UPDATE comparison_verdicts v SET verdict = 'different', model = '${CUT_MODEL}', reason = x.reason
         FROM unnest($1::text[], $2::text[], $3::text[]) AS x(key, was, reason)
         WHERE v.pair_key = x.key AND v.verdict = 'same' AND v.model = x.was`,
        fresh.map((c) => c.pairKey),
        fresh.map((c) => rowOf.get(c.pairKey).model),
        fresh.map((c) => cutReason(c.why, { model: rowOf.get(c.pairKey).model, reason: reasons.get(c.pairKey) }))),
      prisma.$executeRawUnsafe(
        `UPDATE comparison_verdicts v SET verdict = 'same', model = x.model, reason = x.reason
         FROM unnest($1::text[], $2::text[], $3::text[]) AS x(key, model, reason)
         WHERE v.pair_key = x.key AND v.model = '${CUT_MODEL}'`,
        back.map((r) => r.key), back.map((r) => r.was.model), back.map((r) => r.was.reason)),
    ]);
    console.log(`   switched off: ${off}, back on: ${on}`);
  }
} finally {
  await prisma.$disconnect();
}
