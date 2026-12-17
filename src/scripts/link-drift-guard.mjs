// Daily link-drift guard (2026-12-17, lib/link-drift). A 'same' link whose item
// code now names another variant or size — and whose current names no longer
// match — is switched to 'different', so the comparison stops showing another
// product's price. Runs before the 08:30 recount (scrape-chains
// comparison-counts job).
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
const { linkDrifted, DRIFT_EXEMPT_MODELS } = await import('../lib/link-drift.ts');

try {
  const links = (await prisma.comparisonVerdict.findMany({
    where: { verdict: 'same', codeA: { not: null }, codeB: { not: null } },
    select: { pairKey: true, chainA: true, codeA: true, chainB: true, codeB: true, nameA: true, nameB: true, model: true },
  })).filter((l) => !DRIFT_EXEMPT_MODELS.has(l.model));

  // Each code's name today: the store's own name kept by the catalogue runs,
  // else the newest offer row's name.
  const current = new Map();
  const offers = await prisma.discount.findMany({
    where: { chainItemcode: { not: null } },
    select: { supermarket: true, chainItemcode: true, productName: true },
    orderBy: { updatedAt: 'asc' },
  });
  for (const d of offers) current.set(`${d.supermarket}#${d.chainItemcode}`, d.productName);
  const mappings = await prisma.chainProductMapping.findMany({
    where: { itemName: { not: null } },
    select: { supermarket: true, chainItemcode: true, itemName: true },
  });
  for (const m of mappings) current.set(`${m.supermarket}#${m.chainItemcode}`, m.itemName);

  const drifted = links.filter((l) => linkDrifted(l, current.get(`${l.chainA}#${l.codeA}`), current.get(`${l.chainB}#${l.codeB}`)));
  console.log(`🔗 link drift: ${drifted.length} of ${links.length} checked links now join two different products`);
  for (const l of drifted.slice(0, 40)) {
    console.log(`   ${l.model} | ${l.chainA}#${l.codeA} judged «${l.nameA}» now «${current.get(`${l.chainA}#${l.codeA}`) ?? '?'}»`
      + ` | ${l.chainB}#${l.codeB} judged «${l.nameB}» now «${current.get(`${l.chainB}#${l.codeB}`) ?? '?'}»`);
  }

  if (drifted.length > MAX_FLIPS) {
    console.error(`❌ ${drifted.length} > ${MAX_FLIPS}: too many at once — the store names probably went wrong, not the links. Nothing written.`);
    process.exitCode = 1;
  } else if (APPLY && drifted.length > 0) {
    const res = await prisma.comparisonVerdict.updateMany({
      where: { pairKey: { in: drifted.map((l) => l.pairKey) }, verdict: 'same' },
      data: { verdict: 'different', model: 'link-drift', reason: 'the item code now names another variant or size than the one judged' },
    });
    console.log(`   switched off: ${res.count}`);
  } else if (!APPLY) {
    console.log('   (dry run — APPLY=1 to write)');
  }
} finally {
  await prisma.$disconnect();
}
