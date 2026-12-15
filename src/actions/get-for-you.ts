'use server';

// «Για σένα»: the offers that match what this phone's shopper likes and looks
// at (POST /api/v1/for-you). The taste profile never reaches the database — the
// request carries its top items, the answer is computed and forgotten. Rules
// and the reasoning: lib/for-you.
import prisma from '@/lib/prisma';
import * as Sentry from '@sentry/nextjs';
import { unstable_cache } from 'next/cache';
import { browseType } from '@/lib/browse-tree';
import { activePublicDealWhere } from '@/lib/public-deal-filters';
import { FOR_YOU_SHARDS, loadForYouShard } from '@/lib/for-you-index';
import {
  featureLabel,
  rankForYou,
  resolveItems,
  type Candidate,
  type ForYouRequestT,
  type Known,
} from '@/lib/for-you';

// One cache entry per aisle (each far below the 2 MB entry limit), shared by
// every shopper; the tag is the one every listing change already revalidates.
// v2: candidates carry `staple`.
const getShard = unstable_cache(loadForYouShard, ['for-you:shard:v2'], { tags: ['deals:default'], revalidate: 300 });

const CARD_SELECT = {
  id: true, productId: true, supermarket: true, productName: true, category: true,
  discountedPrice: true, originalPrice: true, discountPercent: true, description: true,
  priceVerdict: true, baselinePrice: true, baselineAt: true, impliedPercent: true,
  comparisonCount: true, isCheapestInCluster: true, imageUrl: true,
  validFrom: true, validUntil: true, datesFromSource: true, updatedAt: true,
  source: true, isFeatured: true, featuredLabel: true,
  product: { select: { name: true, imageUrl: true, unitInfo: true } },
} as const;

export async function getForYou(input: ForYouRequestT) {
  return await Sentry.withServerActionInstrumentation('getForYou', { recordResponse: false }, async () => {
    const shards = await Promise.all(FOR_YOU_SHARDS.map((c) => getShard(c)));
    const pool: Candidate[] = shards.flat();

    // What the live pool already knows about the items; the rest (an offer that
    // ended since) is looked up by id — a handful of rows, not a scan.
    const byProduct = new Map<string, Candidate>();
    const byOffer = new Map<string, Candidate>();
    for (const c of pool) {
      byOffer.set(c.id, c);
      if (c.productId && !byProduct.has(c.productId)) byProduct.set(c.productId, c);
    }
    const known = (c: Candidate): Known => ({ productId: c.productId, brand: c.brand, type: c.type, category: c.category });
    const extraProduct = new Map<string, Known>();
    const extraOffer = new Map<string, Known>();
    const needProducts = [...new Set(input.items.map((i) => i.productId).filter((p): p is string => !!p && !byProduct.has(p)))];
    const needOffers = [...new Set(input.items.map((i) => i.offerId).filter((o): o is string => !!o && !byOffer.has(o)))];
    const uuid = /^[0-9a-f-]{36}$/i;
    const [prods, offers] = await Promise.all([
      needProducts.length ? prisma.product.findMany({ where: { id: { in: needProducts.filter((p) => uuid.test(p)) } }, select: { id: true, brand: true, browseCat: true, browseSub: true, browseLeaf: true } }) : [],
      needOffers.length ? prisma.discount.findMany({ where: { id: { in: needOffers.filter((o) => uuid.test(o)) } }, select: { id: true, productId: true, category: true, product: { select: { brand: true } } } }) : [],
    ]);
    for (const p of prods) {
      const t = p.browseCat && p.browseSub ? browseType({ cat: p.browseCat, sub: p.browseSub, leaf: p.browseLeaf }) : null;
      extraProduct.set(p.id, { productId: p.id, brand: p.brand, type: t?.key ?? null, category: null });
    }
    for (const o of offers) extraOffer.set(o.id, { productId: o.productId, brand: o.product?.brand ?? null, type: null, category: o.category });

    const items = resolveItems(input.items, {
      product: (p) => (byProduct.has(p) ? known(byProduct.get(p)!) : extraProduct.get(p)),
      offer: (o) => (byOffer.has(o) ? known(byOffer.get(o)!) : extraOffer.get(o)),
    });
    const result = rankForYou({
      items,
      candidates: pool,
      chains: input.chains,
      only: input.only,
      exclude: input.exclude,
      skip: input.skip,
      limit: input.limit,
      fill: input.fill,
      shown: input.shown,
    });
    if (result.picks.length === 0) return { rows: [], features: [], personal: 0, reason: result.reason ?? ('not-enough-data' as const) };

    const rows = await prisma.discount.findMany({
      where: activePublicDealWhere(new Date(), { id: { in: result.picks.map((c) => c.id) } }),
      select: CARD_SELECT,
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const names = { products: new Map<string, string>(), brands: new Map<string, string>() };
    for (const c of result.picks) {
      const r = byId.get(c.id);
      if (c.productId && r) names.products.set(c.productId, r.product?.name ?? r.productName ?? '');
    }
    for (const it of input.items) if (it.productId && it.title) names.products.set(it.productId, it.title);
    // An offer can end between the index and this read: count personal picks
    // among the rows that are really returned, in order.
    const discovery = new Set(result.discovery ?? []);
    const out = result.picks.map((c) => ({ row: byId.get(c.id), personal: !discovery.has(c.id) }))
      .filter((x): x is { row: NonNullable<typeof x.row>; personal: boolean } => !!x.row);
    return {
      rows: out.map((x) => x.row),
      features: result.features.map((f) => ({ label: featureLabel(f.key, names), level: f.level })),
      personal: out.filter((x) => x.personal).length,
      reason: result.reason,
    };
  });
}
