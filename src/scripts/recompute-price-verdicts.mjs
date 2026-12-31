// Precompute Discount.priceVerdict for every active offer, so card lists can
// show an honest "good deal" badge without a per-row price-history query.
//
// Verdict = computeVerdict(offer.discountedPrice, product's 90-day snapshots) —
// the SAME engine the detail page / modal use live (lib/price-verdict.ts). Only
// positive verdicts ('lowest' | 'good') get surfaced as a badge in the UI; we
// store the raw verdict so the card layer decides.
//
// Also (W2a, 2026-09-16) the shelf baseline of every ΜΟΝΟ offer:
// baselinePrice / baselineAt / impliedPercent from lib/baseline-price — the
// chain's latest `normal` snapshot while its catalog feed is alive. Same
// semantics as the detail view's «Κανονική τιμή» and the comparison sheet's
// shelf rows, so a card can never quote a different «normal» price.
//
// Idempotent. Run daily (after snapshots land) alongside recompute-hotness /
// recompute-categories. New rows written between passes stay null (no badge)
// until the next run — acceptable; the detail view always computes live.
//
// Usage:
//   node src/scripts/recompute-price-verdicts.mjs
//   DRY_RUN=1 node src/scripts/recompute-price-verdicts.mjs
//
// dotenv first (ESM hoist trap).
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import { computeVerdict } from '../lib/price-verdict.ts';
import { stickerText } from '../lib/sticker.ts';
import { computeBaseline, isAtUsualPrice, SHELF_HISTORY_DAYS, MONO_HISTORY_DAYS } from '../lib/baseline-price.ts';
import { loadFreshShelfChains } from '../lib/feed-freshness.ts';
import { offerItemSnapshots, possiblyItemSnapshots } from '../lib/shelf-comparison.ts';
import { isPaidAtTheTill } from '../lib/offer-kinds.ts';
import { updateOffers } from './lib/update-offers.mjs';

const DRY_RUN = process.env.DRY_RUN === '1';
const DAYS = parseInt(process.env.DAYS || '90', 10);

function chunk(arr, n) {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

async function run() {
  const { default: prisma } = await import('../lib/prisma.ts');
  const now = new Date();
  const since = new Date(now.getTime() - DAYS * 86400000);
  const shelfSince = new Date(now.getTime() - SHELF_HISTORY_DAYS * 86400000);
  const monoSince = new Date(now.getTime() - MONO_HISTORY_DAYS * 86400000);

  const deals = await prisma.discount.findMany({
    where: { isActive: true, validUntil: { gt: now } },
    select: {
      id: true, productId: true, supermarket: true, chainItemcode: true, discountedPrice: true, priceVerdict: true,
      offerType: true, description: true, originalPrice: true, baselinePrice: true, baselineAt: true, impliedPercent: true,
    },
  });
  console.log(`🔢 active deals: ${deals.length}${DRY_RUN ? ' (DRY_RUN)' : ''}`);

  const freshChains = await loadFreshShelfChains(prisma, now);
  console.log(`   fresh shelf feeds: ${[...freshChains.keys()].join(', ') || '(none)'}`);

  // productId+chain -> readings[], in chunks (avoids a giant IN).
  //
  // KEYED BY CHAIN, and it must stay that way: the offer page and the modal
  // compute this live per chain (actions/get-price-history.ts). If this pass
  // pooled every chain the way it used to, a card would carry a badge the
  // detail view then refused to show — the same lockstep trap as the
  // comparison chip. Pooling also suppressed badges: an offer that is the
  // cheapest its own store has ever charged looked ordinary next to a rival's
  // lower price.
  const productIds = [...new Set(deals.map((d) => d.productId).filter(Boolean))];
  const priceMap = new Map();
  // productId+chain -> the lowest price we hold per item, from any time.
  const lowMap = new Map();
  // productId+chain -> normal snapshots over the shelf window (baselines).
  const shelfMap = new Map();
  // productId+chain -> mono snapshots (standing-price guard, lib/baseline-price).
  const monoMap = new Map();
  const key = (productId, supermarket) => `${productId}|${supermarket ?? ''}`;
  for (const ids of chunk(productIds, 500)) {
    const [snaps, shelf, lows] = await Promise.all([
      prisma.priceSnapshot.findMany({
        where: { productId: { in: ids }, recordedAt: { gte: since } },
        select: { productId: true, supermarket: true, price: true, chainItemcode: true },
      }),
      // Over a longer window: a stable price has no recent row (snapshots are
      // written only on change).
      prisma.priceSnapshot.findMany({
        where: {
          productId: { in: ids },
          OR: [{ kind: 'normal', recordedAt: { gte: shelfSince } }, { kind: 'mono', recordedAt: { gte: monoSince } }],
        },
        select: { productId: true, supermarket: true, price: true, kind: true, recordedAt: true, lastSeenAt: true, chainItemcode: true },
      }),
      prisma.priceSnapshot.groupBy({
        by: ['productId', 'supermarket', 'chainItemcode'],
        where: { productId: { in: ids }, price: { gt: 0 } },
        _min: { price: true },
      }),
    ]);
    for (const l of lows) {
      const k = key(l.productId, l.supermarket);
      const arr = lowMap.get(k) || [];
      arr.push({ price: l._min.price, chainItemcode: l.chainItemcode });
      lowMap.set(k, arr);
    }
    for (const s of snaps) {
      const k = key(s.productId, s.supermarket);
      const arr = priceMap.get(k) || [];
      arr.push(s);
      priceMap.set(k, arr);
    }
    for (const s of shelf) {
      const k = key(s.productId, s.supermarket);
      const map = s.kind === 'normal' ? shelfMap : monoMap;
      const arr = map.get(k) || [];
      arr.push(s);
      map.set(k, arr);
    }
  }
  console.log(`   (product, chain) series with history: ${priceMap.size}; with shelf prices: ${shelfMap.size}; with mono history: ${monoMap.size}`);

  const tally = {};
  const baselineTally = { withBaseline: 0, belowShelf: 0, notBelowShelf: 0, cleared: 0 };
  const changed = [];
  for (const d of deals) {
    // A product record can hold several items of one chain (Pampers No4 in two
    // packs: «κανονικά ~24,16 €» was the other pack's price, 2026-12-22).
    // A price with Lidl Plus or «Μόνο online» is no price in the store's history (lib/offer-kinds).
    const readings = (map) => (d.productId && isPaidAtTheTill(d.offerType) && map.get(key(d.productId, d.supermarket))) || [];
    const normal = offerItemSnapshots(readings(shelfMap), d.chainItemcode);
    const base = d.productId
      ? computeBaseline({
          supermarket: d.supermarket,
          discountedPrice: d.discountedPrice,
          offerType: d.offerType,
          originalPrice: d.originalPrice,
          normalSnapshots: normal,
          monoSnapshots: possiblyItemSnapshots(readings(monoMap), d.chainItemcode),
          freshChains,
          now,
        })
      : null;
    const lows = possiblyItemSnapshots(readings(lowMap), d.chainItemcode).map((s) => s.price);
    const { verdict: worked } = computeVerdict(
      d.discountedPrice,
      possiblyItemSnapshots(readings(priceMap), d.chainItemcode).map((s) => s.price),
      { everMin: lows.length ? Math.min(...lows) : null, usual: d.originalPrice ?? base?.baselinePrice ?? null },
    );
    // With points or a gift the regular price is the deal's own.
    const priceOnly = d.offerType !== 'points' && !stickerText(d.description);
    const verdict = priceOnly && isAtUsualPrice({ price: d.discountedPrice, baseline: base, normalSnapshots: normal.filter((s) => s.supermarket === d.supermarket) }) ? 'usual' : worked;
    tally[verdict || 'none'] = (tally[verdict || 'none'] || 0) + 1;

    if (base) {
      baselineTally.withBaseline++;
      if (base.impliedPercent > 0) baselineTally.belowShelf++; else baselineTally.notBelowShelf++;
    } else if (d.baselinePrice != null) {
      baselineTally.cleared++;
    }

    const next = {
      priceVerdict: verdict,
      baselinePrice: base ? base.baselinePrice : null,
      baselineAt: base ? base.baselineAt : null,
      impliedPercent: base ? base.impliedPercent : null,
    };
    const same =
      next.priceVerdict === (d.priceVerdict ?? null) &&
      next.baselinePrice === (d.baselinePrice ?? null) &&
      next.impliedPercent === (d.impliedPercent ?? null) &&
      (next.baselineAt?.getTime() ?? null) === (d.baselineAt?.getTime() ?? null);
    if (!same) changed.push({ id: d.id, ...next });
  }
  if (!DRY_RUN) await updateOffers(prisma, changed);

  console.log(`🏁 verdicts + baselines done — updated=${changed.length} unchanged=${deals.length - changed.length}`);
  for (const [v, n] of Object.entries(tally).sort((a, b) => b[1] - a[1])) {
    console.log('   ', String(n).padStart(5), v);
  }
  console.log(`   baselines: ${baselineTally.withBaseline} ΜΟΝΟ offers (${baselineTally.belowShelf} below shelf, ${baselineTally.notBelowShelf} not below), ${baselineTally.cleared} cleared`);
  await prisma.$disconnect();
}

run().catch((e) => { console.error(`\n❌ ${e.stack || e.message}`); process.exit(1); });
