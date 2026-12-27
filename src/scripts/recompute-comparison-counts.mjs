// Precompute Discount.comparisonCount for every active offer: the number of
// OTHER chains its price-comparison sheet would render rows for (cross-chain
// offers passing the pack/variant guards + barcode-gated shelf prices).
// Cards use it to advertise «Τιμές σε N καταστήματα» — comparison is the
// product's core promise and was invisible until clicked.
//
// The rows come from src/lib/store-comparison.ts, the same call that fills the
// offer's page and the lists.
//
// Idempotent. Run daily in the resolvers-all job AFTER the resolvers (counts
// reflect the rows they just linked). Between two runs every import counts again
// what it touched (lib/comparison-marks).
//
// Usage:
//   node src/scripts/recompute-comparison-counts.mjs
//   DRY_RUN=1 node src/scripts/recompute-comparison-counts.mjs
//
// dotenv first (ESM hoist trap).
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import { loadFreshShelfChains } from '../lib/feed-freshness.ts';
import { loadVerdictLookup } from '../lib/comparison-verdict.ts';
import { loadAllLinks } from '../lib/item-links.ts';
import { countMarks, MARK_FIELDS, publiclyVisible, saveMarks } from './lib/comparison-marks.mjs';

const DRY_RUN = process.env.DRY_RUN === '1';

async function run() {
  const { default: prisma } = await import('../lib/prisma.ts');
  const now = new Date();

  const active = await prisma.discount.findMany({
    where: { isActive: true, validUntil: { gt: now } },
    select: MARK_FIELDS,
  });
  console.log(`🔢 active deals: ${active.length}${DRY_RUN ? ' (DRY_RUN)' : ''}`);

  const [freshChains, verdictOf, links] = await Promise.all([loadFreshShelfChains(prisma, now), loadVerdictLookup(prisma), loadAllLinks(prisma)]);
  console.log(`   fresh shelf feeds: ${[...freshChains.keys()].sort().join(', ') || '(none)'}`);
  const marks = await countMarks(prisma, active, {
    now,
    known: { freshChains, verdictOf, links, offers: active.filter(publiclyVisible) },
  });
  const tally = new Map();
  for (const m of marks) tally.set(m.comparisonCount, (tally.get(m.comparisonCount) || 0) + 1);
  const withComparison = marks.filter((m) => m.comparisonCount > 0).length;
  const cheapest = marks.filter((m) => m.isCheapestInCluster).length;
  const updated = marks.filter((m) => m.wrong).length;
  if (!DRY_RUN) await saveMarks(prisma, marks);

  console.log(`🏁 comparison counts done — updated=${updated}, offers with a comparison: ${withComparison}/${active.length}, cheapest in their cluster: ${cheapest}`);
  for (const [count, n] of [...tally.entries()].sort((a, b) => a[0] - b[0])) {
    console.log('   ', `${count} chains:`, n);
  }
  await prisma.$disconnect();
}

run().catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
