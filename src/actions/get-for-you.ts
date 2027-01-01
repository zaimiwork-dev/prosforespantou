'use server';

// «Για σένα»: the offers that match what this phone's shopper likes and looks
// at (POST /api/v1/for-you). The taste profile never reaches the database — the
// request carries its top items, the answer is computed and forgotten. Rules
// and the reasoning: lib/for-you.
import prisma from '@/lib/prisma';
import * as Sentry from '@sentry/nextjs';
import { CARD_COLUMNS } from '@/lib/api/deal-card';
import { offerCategory } from '@/lib/display-category';
import { browseType } from '@/lib/browse-tree';
import { familyKey } from '@/lib/deal-family';
import { activePublicDealWhere } from '@/lib/public-deal-filters';
import { forYouPool } from '@/lib/for-you-index';
import {
  featureLabel,
  rankForYou,
  resolveItems,
  type Candidate,
  type ForYouRequestT,
  type Hidden,
  type Known,
} from '@/lib/for-you';

export async function getForYou(input: ForYouRequestT) {
  return await Sentry.withServerActionInstrumentation('getForYou', { recordResponse: false }, async () => {
    const pool: Candidate[] = await forYouPool();

    // What the live pool already knows about the items; the rest (an offer that
    // ended since) is looked up by id — a handful of rows, not a scan.
    const byProduct = new Map<string, Candidate>();
    const byOffer = new Map<string, Candidate>();
    for (const c of pool) {
      byOffer.set(c.id, c);
      if (c.productId && !byProduct.has(c.productId)) byProduct.set(c.productId, c);
    }
    const known = (c: Candidate): Known => ({ productId: c.productId, brand: c.brand, type: c.type, category: c.category, fit: c.fit });
    const extraProduct = new Map<string, Known & { maker: string | null }>();
    const extraOffer = new Map<string, Known>();
    // «×» sends away a product (or an offer without one): no longer on offer, it is read too.
    const away = input.hidden ?? [];
    const needProducts = [...new Set([...input.items.map((i) => i.productId), ...away.filter((h) => !byOffer.has(h))].filter((p): p is string => !!p && !byProduct.has(p)))];
    const needOffers = [...new Set(input.items.map((i) => i.offerId).filter((o): o is string => !!o && !byOffer.has(o)))];
    const uuid = /^[0-9a-f-]{36}$/i;
    const [prods, offers] = await Promise.all([
      needProducts.length ? prisma.product.findMany({ where: { id: { in: needProducts.filter((p) => uuid.test(p)) } }, select: { id: true, name: true, brand: true, browseCat: true, browseSub: true, browseLeaf: true } }) : [],
      needOffers.length ? prisma.discount.findMany({ where: { id: { in: needOffers.filter((o) => uuid.test(o)) } }, select: { id: true, productId: true, productName: true, category: true, product: { select: { brand: true, browseCat: true, browseSub: true } } } }) : [],
    ]);
    for (const p of prods) {
      const t = p.browseCat && p.browseSub ? browseType({ cat: p.browseCat, sub: p.browseSub, leaf: p.browseLeaf }) : null;
      extraProduct.set(p.id, { productId: p.id, brand: p.brand, type: t?.key ?? null, category: null, maker: familyKey(p.brand) ?? familyKey(p.name) });
    }
    for (const o of offers) extraOffer.set(o.id, { productId: o.productId, brand: o.product?.brand ?? null, type: null, category: offerCategory(o) });

    const items = resolveItems(input.items, {
      product: (p) => (byProduct.has(p) ? known(byProduct.get(p)!) : extraProduct.get(p)),
      offer: (o) => (byOffer.has(o) ? known(byOffer.get(o)!) : extraOffer.get(o)),
    });
    const hidden = away.flatMap((id): Hidden[] => {
      const h = byProduct.get(id) ?? byOffer.get(id) ?? extraProduct.get(id);
      return h ? [{ maker: h.maker ?? null, type: h.type }] : [];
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
      hidden,
    });
    if (result.picks.length === 0) return { rows: [], features: [], personal: 0, reason: result.reason ?? ('not-enough-data' as const) };

    const rows = await prisma.discount.findMany({
      where: activePublicDealWhere(new Date(), { id: { in: result.picks.map((c) => c.id) } }),
      select: CARD_COLUMNS,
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
