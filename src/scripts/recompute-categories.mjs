// One-time category backfill — re-derive Discount.category with the shared
// keyword categorizer and preserve each row's prior label as subcategory.
//
// Before this, category assignment was per-chain and dumped huge shares into
// "Άλλο" (masoutis 99.9%, mymarket 41%). New writes go through
// lib/categories.ts at ingest/resolve time; this re-applies the same logic to
// the existing active rows so the catalogue is consistent immediately.
//
// subcategory = the row's previous category (the chain's native-ish label),
// dropped when it was "Άλλο" (carries no information). Note: mymarket's truly
// granular native category was discarded by the old adapter, so its subcategory
// only becomes granular on the next adapter run — this backfill self-heals.
//
// Usage:
//   node src/scripts/recompute-categories.mjs
//   DRY_RUN=1 node src/scripts/recompute-categories.mjs
//
// dotenv first (ESM hoist trap).
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import { categorize, categorizeForChain, DEPARTMENTS } from '../lib/categories.ts';
import { updateOffers } from './lib/update-offers.mjs';

const DEPT_SET = new Set(DEPARTMENTS);

// Chains whose ADAPTER sets the department from the chain's own site taxonomy
// (vs. ingest-time keyword guessing). Only these get provenance protection.
const ADAPTER_TAXONOMY_CHAINS = new Set(['sklavenitis']);

const DRY_RUN = process.env.DRY_RUN === '1';

async function run() {
  const { default: prisma } = await import('../lib/prisma.ts');
  const now = new Date();

  const deals = await prisma.discount.findMany({
    where: { isActive: true, validUntil: { gt: now } },
    select: { id: true, productName: true, category: true, subcategory: true, supermarket: true },
  });
  console.log(`🔢 active deals to recategorize: ${deals.length}${DRY_RUN ? ' (DRY_RUN)' : ''}`);

  const tally = {};
  const changed = [];
  for (const d of deals) {
    // True native = an existing granular subcategory, else the category if it
    // still holds a raw native label (not a department). NEVER treat a
    // department as native — that's what made a 2nd run overwrite real natives.
    // Idempotent: once category=dept and subcategory=native|null, stable.
    const native =
      d.subcategory && !DEPT_SET.has(d.subcategory) ? d.subcategory
      : !DEPT_SET.has(d.category) ? d.category
      : null;
    let dept;
    if (native) {
      // Per-chain native map first (the strongest signal), then the
      // alias/keyword chain. NOT the current category — feeding it back
      // would freeze wrong categories and make the backfill a no-op.
      dept = categorizeForChain(d.supermarket, d.productName, native).dept;
    } else if (
      ADAPTER_TAXONOMY_CHAINS.has(d.supermarket) &&
      d.category && d.category !== 'Άλλο' && DEPT_SET.has(d.category)
    ) {
      // PROVENANCE RULE — but ONLY for chains whose adapter derives the
      // department from the chain's own taxonomy (sklavenitis href slugs).
      // Re-deriving those from the NAME is a strictly weaker signal and is
      // exactly how "Klinex Λεμόνι" once landed in Φρούτα & Λαχανικά.
      // Keyword-derived chains (masoutis, lidl) must stay re-derivable, or
      // old keyword mistakes freeze forever.
      dept = d.category;
    } else {
      dept = categorize(d.productName, null);
    }
    // Never demote a specific category to Άλλο: the keyword engine's Άλλο
    // means "no signal", not evidence — the stored label may carry knowledge
    // the keywords don't have (LLM resolver / admin / a richer past native).
    if (dept === 'Άλλο' && d.category && d.category !== 'Άλλο' && DEPT_SET.has(d.category)) {
      dept = d.category;
    }
    tally[dept] = (tally[dept] || 0) + 1;
    if (dept !== d.category || native !== (d.subcategory ?? null)) changed.push({ id: d.id, category: dept, subcategory: native });
  }
  // A failed batch throws: this script once reported writes the database lost.
  if (!DRY_RUN) await updateOffers(prisma, changed);

  console.log(`🏁 recategorize done — updated=${changed.length} unchanged=${deals.length - changed.length}`);
  const sorted = Object.entries(tally).sort((a, b) => b[1] - a[1]);
  console.log('   resulting department distribution:');
  for (const [dept, n] of sorted) console.log('   ', String(n).padStart(5), dept);
  await prisma.$disconnect();
}

run().catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
