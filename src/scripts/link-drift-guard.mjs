// Daily link-drift guard (2026-12-17, lib/link-drift). A 'same' link whose item
// code now names another variant or size — and whose current names no longer
// match — is switched to 'different', so the comparison stops showing another
// product's price. Runs before the 08:30 recount (scrape-chains
// comparison-counts job).
//
// And links the AI made between two makers («Κλιάφα» and «Βίκος» orangeade, 2027-01-01)
// become «unsure». The judge's new answers pass the same rule before they are saved
// (verify-comparisons.mjs); this looks at the ones already there.
//
// Usage:
//   node src/scripts/link-drift-guard.mjs            (dry run: prints, writes nothing)
//   APPLY=1 node src/scripts/link-drift-guard.mjs
//
// Safety: more than MAX_FLIPS in one run means the store names themselves went
// wrong (a broken catalogue run), not the links — nothing is written and the
// step fails, so a person looks.
//
// dotenv first (ESM hoist trap).
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

const APPLY = process.env.APPLY === '1';
const MAX_FLIPS = Number(process.env.MAX_FLIPS ?? 150);

const { default: prisma } = await import('../lib/prisma.ts');
const { linkDrifted, joinsTwoMakers, DRIFT_EXEMPT_MODELS } = await import('../lib/link-drift.ts');

try {
  const links = (await prisma.comparisonVerdict.findMany({
    where: { verdict: 'same', codeA: { not: null }, codeB: { not: null } },
    select: { pairKey: true, chainA: true, codeA: true, chainB: true, codeB: true, nameA: true, nameB: true, model: true },
  })).filter((l) => !DRIFT_EXEMPT_MODELS.has(l.model));

  // Each code's name today: the store's own name kept by the catalogue runs,
  // else the newest offer row's name. Asked only for the codes of these links:
  // reading every offer ever seen and every mapping brought ~140,000 rows a night.
  const names = await prisma.$queryRaw`
    WITH used AS (
      SELECT chain_a AS chain, code_a AS code FROM comparison_verdicts
      WHERE verdict = 'same' AND code_a IS NOT NULL AND code_b IS NOT NULL AND model <> ALL (${[...DRIFT_EXEMPT_MODELS]}::text[])
      UNION SELECT chain_b, code_b FROM comparison_verdicts
      WHERE verdict = 'same' AND code_a IS NOT NULL AND code_b IS NOT NULL AND model <> ALL (${[...DRIFT_EXEMPT_MODELS]}::text[])
    ), named AS (
      SELECT u.chain, u.code, m.item_name FROM used u
      LEFT JOIN chain_product_mappings m ON m.supermarket = u.chain AND m.chain_itemcode = u.code
    )
    SELECT chain, code, item_name AS name FROM named WHERE item_name IS NOT NULL
    UNION ALL
    (SELECT DISTINCT ON (n.chain, n.code) n.chain, n.code, d.product_name
     FROM named n JOIN discounts d ON d.supermarket = n.chain AND d.chain_itemcode = n.code
     WHERE n.item_name IS NULL ORDER BY n.chain, n.code, d.updated_at DESC)`;
  const current = new Map(names.map((n) => [`${n.chain}#${n.code}`, n.name]));

  const today = (l) => [current.get(`${l.chainA}#${l.codeA}`), current.get(`${l.chainB}#${l.codeB}`)];
  const drifted = links.filter((l) => linkDrifted(l, ...today(l)));
  const twoMakers = links.filter((l) => !drifted.includes(l) && joinsTwoMakers(l, ...today(l)));
  console.log(`🔗 link drift: ${drifted.length} of ${links.length} checked links now join two different products`);
  for (const l of drifted.slice(0, 40)) {
    console.log(`   ${l.model} | ${l.chainA}#${l.codeA} judged «${l.nameA}» now «${current.get(`${l.chainA}#${l.codeA}`) ?? '?'}»`
      + ` | ${l.chainB}#${l.codeB} judged «${l.nameB}» now «${current.get(`${l.chainB}#${l.codeB}`) ?? '?'}»`);
  }

  console.log(`🔗 two makers: ${twoMakers.length} links of the AI`);
  for (const l of twoMakers.slice(0, 40)) console.log(`   ${l.chainA}#${l.codeA} «${l.nameA}» | ${l.chainB}#${l.codeB} «${l.nameB}»`);

  if (drifted.length + twoMakers.length > MAX_FLIPS) {
    console.error(`❌ ${drifted.length + twoMakers.length} > ${MAX_FLIPS}: too many at once — the store names probably went wrong, not the links. Nothing written.`);
    process.exitCode = 1;
  } else if (APPLY && drifted.length + twoMakers.length > 0) {
    const off = (list, data) => prisma.comparisonVerdict.updateMany({ where: { pairKey: { in: list.map((l) => l.pairKey) }, verdict: 'same' }, data });
    const res = await off(drifted, { verdict: 'different', model: 'link-drift', reason: 'the item code now names another variant or size than the one judged' });
    const two = await off(twoMakers, { verdict: 'unsure', model: 'link-drift', reason: 'the two names begin with two makers and no barcode proves them one product' });
    console.log(`   switched off: ${res.count} + ${two.count}`);
  } else if (!APPLY) {
    console.log('   (dry run — APPLY=1 to write)');
  }
} finally {
  await prisma.$disconnect();
}
