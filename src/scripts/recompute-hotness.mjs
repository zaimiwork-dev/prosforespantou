// The order of the lists: every live offer's hotScore, worked out for all of them
// together (src/lib/hotness.ts: what homes buy, what they know, how good the price
// is, then the mixing of shelves, brands and stores). Importers only write a middling
// estimate for a new offer; this is the authority.
//
// Our own shoppers count by the last RECENT_DAYS days of clicks and list adds, so an
// offer nobody opens any more cools off.
//
// A step of the nightly resolvers, of the 08:30 counts and of retry-failed. All stores
// and sources: the list mixes them, so no SOURCE filter here.
//
// Usage:
//   node src/scripts/recompute-hotness.mjs           # all live offers
//   DRY_RUN=1 node src/scripts/recompute-hotness.mjs # report only, with the first 40
//
// dotenv first (ESM hoist trap — DB import comes later).
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import { computeHotScore, estimateHotScore, spreadScores } from '../lib/hotness.ts';
import { linkedItems, loadAllLinks } from '../lib/item-links.ts';
import { shelfKey } from '../lib/demand.ts';
import { displayedSaving } from '../lib/displayed-saving.ts';
import { offerUnitPrice, recordSize } from '../lib/offer-unit.ts';
import { unitRanks } from '../lib/unit-rank.ts';
import { departmentOf } from '../lib/shelf-department.ts';
import { RETIRED_SUPERMARKET_IDS } from '../lib/constants.js';
import { updateOffers } from './lib/update-offers.mjs';

const DRY_RUN = process.env.DRY_RUN === '1';
const RECENT_DAYS = parseInt(process.env.RECENT_DAYS || '14', 10);

async function run() {
  const { default: prisma } = await import('../lib/prisma.ts');
  const now = new Date();
  const since = new Date(now.getTime() - RECENT_DAYS * 86_400_000);

  // How many different shoppers opened or listed each offer lately.
  const shoppers = (eventType) => prisma.$queryRaw`
    SELECT "discountId"::text AS id, count(DISTINCT "sessionId")::int AS n FROM click_events
    WHERE "eventType" = ${eventType} AND "discountId" IS NOT NULL AND "sessionId" IS NOT NULL AND "createdAt" > ${since} GROUP BY 1`;
  const [clickRows, addRows] = await Promise.all([shoppers('deal_click'), shoppers('list_add')]);
  const clicksById = new Map(clickRows.map((r) => [r.id, r.n]));
  const addsById = new Map(addRows.map((r) => [r.id, r.n]));
  console.log(`📈 last ${RECENT_DAYS} days: ${clickRows.length} offers opened, ${addRows.length} put on a list`);

  const [deals, counted, links] = await Promise.all([
    prisma.discount.findMany({
      where: { isActive: true, validUntil: { gt: now } },
      select: {
        id: true, productId: true, supermarket: true, productName: true, description: true, category: true,
        discountedPrice: true, originalPrice: true, discountPercent: true, baselinePrice: true, impliedPercent: true, baselineAt: true,
        chainItemcode: true, createdAt: true, hotScore: true, priceVerdict: true, isCheapestInCluster: true, comparisonCount: true,
        product: { select: { name: true, unitInfo: true, browseCat: true, browseSub: true, browseLeaf: true } },
      },
    }),
    // How many of the stores we follow sell each product.
    prisma.$queryRaw`
      SELECT product_id::text AS id, count(DISTINCT supermarket)::int AS n FROM chain_product_mappings
      WHERE product_id IS NOT NULL AND NOT (supermarket = ANY(${[...RETIRED_SUPERMARKET_IDS]})) GROUP BY 1`,
    loadAllLinks(prisma),
  ]);
  // One product often stands on two or three records, joined by a barcode (lib/item-links). Per
  // record, TOTAL 2% looked like a product of two stores, and the first sixty offers held it
  // twice at one price (persona test r11, Μιχάλης).
  const onRecord = new Map(counted.map((r) => [r.id, r.n]));
  const groupOf = (d) => linkedItems(links, { chain: d.supermarket, code: d.chainItemcode });
  const storesOf = (d) => Math.max(onRecord.get(d.productId) ?? 1,
    new Set([d.supermarket, ...groupOf(d).map((i) => i.chain).filter((c) => !RETIRED_SUPERMARKET_IDS.has(c))]).size);
  const productOf = (d) => {
    const group = groupOf(d);
    return group.length ? [`${d.supermarket}#${d.chainItemcode}`, ...group.map((i) => `${i.chain}#${i.code}`)].sort()[0] : d.productId;
  };
  console.log(`🔢 active deals to score: ${deals.length}${DRY_RUN ? ' (DRY_RUN)' : ''}`);

  // The rows no list shows (lib/public-deal-filters) must not use up a place.
  const shown = (d) => d.supermarket !== 'mymarket' || d.originalPrice != null || d.description != null;
  const shelfOf = (d) => (d.product ? { cat: d.product.browseCat, sub: d.product.browseSub, leaf: d.product.browseLeaf } : null);
  const unitRank = unitRanks(deals.map((d) => ({
    id: d.id,
    shelf: shelfKey(shelfOf(d)),
    unit: offerUnitPrice({ name: d.productName, price: d.discountedPrice, description: d.description, unitInfo: recordSize(d.product) }),
  })));
  const facts = (d) => ({
    productName: d.productName,
    description: d.description,
    shelf: shelfOf(d),
    category: departmentOf(d.product?.browseCat, d.product?.browseSub, d.category),
    saving: displayedSaving(d),
    createdAt: d.createdAt,
    stores: storesOf(d),
    clicks: clicksById.get(d.id) || 0,
    listAdds: addsById.get(d.id) || 0,
    priceVerdict: d.priceVerdict,
    cheapestInCluster: d.isCheapestInCluster,
    comparisonCount: d.comparisonCount,
    unitRank: unitRank.get(d.id) ?? null,
    jitterKey: d.id,
    now,
  });
  const mixed = spreadScores(deals.filter(shown).map((d) => {
    const f = facts(d);
    return { id: d.id, score: computeHotScore(f), store: d.supermarket, shelf: shelfKey(f.shelf), product: productOf(d), name: d.productName, price: d.discountedPrice };
  }));
  if (DRY_RUN) {
    const first = deals.filter(shown).sort((a, b) => mixed.get(b.id) - mixed.get(a.id)).slice(0, 40);
    for (const d of first) console.log(`   ${mixed.get(d.id).toFixed(1).padStart(5)}  ${d.supermarket.padEnd(12)} ${d.discountedPrice} €  ${d.productName.slice(0, 70)}`);
  }

  // A change too small to move an offer is not worth a write: 18,000 of them every
  // night is work for the database and nothing for the shopper.
  const changed = [];
  for (const d of deals) {
    const hotScore = mixed.get(d.id) ?? estimateHotScore(facts(d));
    if (Math.abs((d.hotScore ?? 0) - hotScore) >= Math.max(0.02, 0.02 * hotScore)) changed.push({ id: d.id, hotScore });
  }
  if (!DRY_RUN) await updateOffers(prisma, changed);
  console.log(`🏁 hotScore recompute done — updated=${changed.length} unchanged=${deals.length - changed.length}`);
  await prisma.$disconnect();
}

run().catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
