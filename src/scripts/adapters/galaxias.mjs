// Γαλαξίας adapter (owner 2026-11-23: «we need offers from galaksias»).
//
// Usage:
//   FEED=web     node src/scripts/adapters/galaxias.mjs   # e-shop offers
//   FEED=leaflet node src/scripts/adapters/galaxias.mjs   # the «ΦΥΛΛΑΔΙΟ» offers
//   DRY_RUN=1 …                                           # fetch + map, no DB writes
//   GALAXIAS_CACHE=/tmp/galaxias.json                     # reuse one walk per job
//
// Source: the shop's public Magento GraphQL (lib/galaxias-api — one walk of the
// whole catalogue, ~10k products, ~5 min). Offers are its promotion rules as
// its own site computes them (lib/galaxias-promos): price cuts (−15%, −1 €,
// campaign prices) with the regular price struck through, and «1+1» / «−10%
// με αγορά 2 τεμ.» deals at the one-item price with the deal as the sticker.
// Rules tagged «ΦΥΛΛΑΔΙΟ» go to the leaflet feed, the rest to the web feed
// (like Μασούτης' two feeds). Dates are the shop's own. The item code is the
// barcode (EAN-13), so offers link to products by barcode.
import { athensTime, athensToday } from '../lib/athens-dates.mjs';
import { ingestOffers, printReport } from '../lib/ingest-offers.mjs';
import { mirrorImages } from '../lib/mirror-images.mjs';
import { loadProducts, topCategory, imageOf } from '../lib/galaxias-api.mjs';
import { galaxiasPrice } from '../lib/galaxias-promos.mjs';
import { shelfNames } from '../lib/galaxias-names.mjs';
import { realPrice, unitOf } from '../lib/galaxias-units.mjs';
import { isOnServerOf } from '../../lib/chain-images.ts';
import { withUnitNote } from '../../lib/offer-unit.ts';

const DRY_RUN = process.env.DRY_RUN === '1';
const FEED = process.env.FEED;
if (FEED !== 'web' && FEED !== 'leaflet') {
  console.error('FEED must be "web" or "leaflet"');
  process.exit(2);
}

// The shop's dates are Greek calendar days; an offer runs to the end of its last day.
const startOf = (d) => (d ? athensTime(...d.split('-')).toISOString() : undefined);
const endOf = (d) => (d ? athensTime(...d.split('-'), 23, 59, 59).toISOString() : undefined);

async function run() {
  console.log(`🛒 Γαλαξίας adapter — ${FEED}${DRY_RUN ? ' (DRY_RUN)' : ''}`);
  const { products, partial, total } = await loadProducts({ cachePath: process.env.GALAXIAS_CACHE });
  const today = athensToday();
  const { default: prisma } = await import('../../lib/prisma.ts');
  const nameOf = await shelfNames(prisma, products);
  const items = [];
  for (const p of products) {
    const { offer } = galaxiasPrice(realPrice(p), p.catalog_rules, today);
    if (!offer || offer.leaflet !== (FEED === 'leaflet')) continue;
    const name = nameOf(p);
    if (!name || !(offer.price > 0)) continue;
    items.push({
      name,
      price: offer.price,
      originalPrice: offer.originalPrice,
      chainItemcode: String(p.sku),
      barcode: String(p.sku),
      category: topCategory(p) ?? 'Άλλο',
      imageUrl: imageOf(p),
      validFrom: startOf(offer.validFrom),
      validUntil: endOf(offer.validUntil),
      description: unitOf(p) ? withUnitNote(offer.label, unitOf(p)) : offer.label,
      offerType: offer.kind === 'points' ? 'points' : offer.originalPrice ? 'strikethrough' : 'mono',
    });
  }
  console.log(`   ${items.length} ${FEED} offers today (${today}) from ${products.length}/${total} products${partial ? ' — PARTIAL walk' : ''}`);
  // Our own copy of each photo, 600 new ones a run: the rest link the store's until the next one.
  // A new photo has a new address there, so a copy never gets old.
  const mirror = DRY_RUN ? { warnings: [] } : await mirrorImages({ chain: 'galaxias', items, match: (u) => isOnServerOf('galaxias', u), paceMs: 200, maxNew: 600 });
  const report = await ingestOffers({
    chain: 'galaxias',
    source: FEED,
    items,
    dryRun: DRY_RUN,
    partial,
    extraWarnings: [...(partial ? ['Γαλαξίας walk was partial (a page failed) — stale offers were not deactivated.'] : []), ...mirror.warnings],
  });
  printReport(report);
  process.exit(report.healthOk || DRY_RUN ? 0 : 1);
}

run().catch((e) => { console.error(`❌ ${e.stack || e.message}`); process.exit(1); });
