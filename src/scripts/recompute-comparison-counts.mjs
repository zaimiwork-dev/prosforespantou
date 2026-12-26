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
// reflect the rows they just linked). Offers written between passes stay at
// their previous count (new rows: 0 = no chip) until the next run — the sheet
// itself always computes live, so a stale chip under-promises, never lies.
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
import { isCheapestInCluster } from '../lib/comparison-count.ts';
import { loadRivals } from '../lib/store-comparison.ts';
import { loadFreshShelfChains } from '../lib/feed-freshness.ts';
import { loadVerdictLookup } from '../lib/comparison-verdict.ts';
import { loadAllLinks } from '../lib/item-links.ts';
import { isPaidAtTheTill } from '../lib/offer-kinds.ts';
import { updateOffers } from './lib/update-offers.mjs';

const DRY_RUN = process.env.DRY_RUN === '1';

function chunk(arr, n) {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

// JS twin of lib/public-deal-filters PUBLIC_DEAL_VISIBILITY_WHERE — the sheet
// only renders publicly-visible rows, so hidden mymarket rows must not count,
// nor a price that is not paid at the till (Lidl Plus, «Μόνο online»; lib/offer-kinds).
const publiclyVisible = (d) =>
  isPaidAtTheTill(d.offerType) && (d.supermarket !== 'mymarket' || d.originalPrice != null || d.description != null);

async function run() {
  const { default: prisma } = await import('../lib/prisma.ts');
  const now = new Date();

  const active = await prisma.discount.findMany({
    where: { isActive: true, validUntil: { gt: now } },
    select: {
      id: true,
      productId: true,
      productName: true,
      supermarket: true,
      chainItemcode: true,
      discountedPrice: true,
      originalPrice: true,
      description: true,
      offerType: true,
      comparisonCount: true,
      isCheapestInCluster: true,
      product: { select: { barcode: true } },
    },
  });
  console.log(`🔢 active deals: ${active.length}${DRY_RUN ? ' (DRY_RUN)' : ''}`);

  const [freshChains, verdictOf, links] = await Promise.all([loadFreshShelfChains(prisma, now), loadVerdictLookup(prisma), loadAllLinks(prisma)]);
  console.log(`   fresh shelf feeds: ${[...freshChains.keys()].sort().join(', ') || '(none)'}`);
  const { rivals } = await loadRivals(prisma, active.map((d) => ({ ...d, key: d.id, offerId: d.id, barcode: d.product?.barcode ?? null })), {
    now,
    known: { freshChains, verdictOf, links, offers: active.filter(publiclyVisible) },
  });

  // Compute, then group changed rows by their new (count, cheapest) pair → one
  // updateMany per distinct value instead of 15k single-row updates.
  // The count and the «cheapest» flag come from the SAME rows, so they cannot disagree.
  const changedByValue = new Map();
  const tally = new Map();
  let withComparison = 0;
  let cheapest = 0;
  for (const d of active) {
    const rows = rivals.get(d.id) ?? [];
    const count = new Set(rows.map((r) => r.supermarket)).size;
    // A hidden row (public visibility) is never shown, so it cannot be
    // «cheapest» on screen either.
    const isCheapest = publiclyVisible(d) && isCheapestInCluster(d.discountedPrice, rows);
    tally.set(count, (tally.get(count) || 0) + 1);
    if (count > 0) withComparison++;
    if (isCheapest) cheapest++;
    if (count !== d.comparisonCount || isCheapest !== d.isCheapestInCluster) {
      const k = `${count}|${isCheapest}`;
      const entry = changedByValue.get(k) || { count, isCheapest, ids: [] };
      entry.ids.push(d.id);
      changedByValue.set(k, entry);
    }
  }

  let updated = 0;
  for (const { count, isCheapest, ids } of changedByValue.values()) {
    for (const batch of chunk(ids, 1000)) {
      if (!DRY_RUN) {
        await updateOffers(prisma, batch.map((id) => ({ id, comparisonCount: count, isCheapestInCluster: isCheapest })));
      }
      updated += batch.length;
    }
  }

  console.log(`🏁 comparison counts done — updated=${updated}, offers with a comparison: ${withComparison}/${active.length}, cheapest in their cluster: ${cheapest}`);
  for (const [count, n] of [...tally.entries()].sort((a, b) => a[0] - b[0])) {
    console.log('   ', `${count} chains:`, n);
  }
  await prisma.$disconnect();
}

run().catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
