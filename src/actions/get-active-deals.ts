'use server';

import prisma from '@/lib/prisma';
import { unstable_cache } from 'next/cache';
import { dedupeDeals } from '@/lib/dedupe-deals';
import { capPerFamily } from '@/lib/deal-family';
import { activePublicDealWhere, withPublicDealVisibility } from '@/lib/public-deal-filters';
import { ESSENTIALS, matchesEssential, normalizeName, pickEssentials, type Recognition } from '@/lib/weekly-essentials';
import { cardUnitPrice } from '@/lib/api/deal-card';
import { orderByUnit } from '@/lib/unit-sort';

const getDefaultDeals = unstable_cache(
  async (limit: number) => {
    const now = new Date();
    const where = activePublicDealWhere(now);

    const [deals, total] = await Promise.all([
      prisma.discount.findMany({
        where,
        include: { store: true, leaflet: true, product: true },
        // Default sort = fylladio-style hotness (KVI/brand/mechanic + clicks +
        // verdict + recency). id last = fully deterministic pagination.
        orderBy: [{ hotScore: 'desc' }, { validUntil: 'asc' }, { id: 'asc' }],
        take: limit
      }),
      prisma.discount.count({ where }),
    ]);
    return { deals, total };
  },
  ['deals:default'],
  { tags: ['deals:default'], revalidate: 300 }
);

import * as Sentry from "@sentry/nextjs";

/**
 * Fetches active discounts from the database with filtering and pagination.
 */
type SortBy = 'hot' | 'expiring' | 'discount' | 'newest' | 'price_asc' | 'price_desc' | 'unit_asc';

// Every sort ends on { id } so equal-key rows keep a stable order across
// requests and pagination pages (Postgres otherwise returns ties arbitrarily).
const orderByFor = (sortBy: SortBy): any => {
  if (sortBy === 'discount') return [{ discountPercent: { sort: 'desc', nulls: 'last' } }, { validUntil: 'asc' }, { id: 'asc' }];
  if (sortBy === 'newest') return [{ createdAt: 'desc' }, { id: 'asc' }];
  if (sortBy === 'expiring') return [{ validUntil: 'asc' }, { id: 'asc' }];
  if (sortBy === 'price_asc') return [{ discountedPrice: 'asc' }, { validUntil: 'asc' }, { id: 'asc' }];
  if (sortBy === 'price_desc') return [{ discountedPrice: 'desc' }, { validUntil: 'asc' }, { id: 'asc' }];
  // 'hot' (default): merchandising rank. 'unit_asc' is ordered in code (below).
  return [{ hotScore: 'desc' }, { validUntil: 'asc' }, { id: 'asc' }];
};

// One branch of the «Όλα τα προϊόντα» tree (lib/browse-tree.ts), through the
// offer's product's place; ids checked by the API (isBrowsePath).
export type DealPlace = { cat: string; sub?: string; leaf?: string };
const placeKey = (p?: DealPlace) => (p ? [p.cat, p.sub ?? '', p.leaf ?? ''].join('/') : '');

function dealsWhere(now: Date, supermarketId: string, category: string | string[], preferredSMs?: string[], place?: DealPlace) {
  const where: any = activePublicDealWhere(now);
  if (place) {
    where.product = { is: { browseCat: place.cat, ...(place.sub ? { browseSub: place.sub } : {}), ...(place.leaf ? { browseLeaf: place.leaf } : {}) } };
  }
  if (supermarketId !== 'all') {
    where.supermarket = supermarketId;
  } else if (preferredSMs && preferredSMs.length > 0) {
    where.supermarket = { in: preferredSMs };
  }
  if (Array.isArray(category)) {
    if (category.length > 0) where.category = { in: category.slice(0, 8) };
  } else if (category !== 'all') {
    where.category = category;
  }
  return where;
}

// «Φθηνότερο ανά κιλό» (persona round 6, Κώστας). The unit price comes from the
// name and size text in code (lib/pack-info), so SQL cannot sort by it: the
// whole filtered set is ordered once (lib/unit-sort, the card's own €/κιλό)
// and cached per filter; each page then loads its rows by id. Runs purge
// 'deals:default' after writing, so the order follows the data.
// Above every active offer (15.428 on 2026-12-10): at 8000 the count read
// «8.000 προσφορές» against 15.428 on Αρχική (Νίκος, Ελένη, round 7). Only the
// ids are cached (~30 B each), well under the 2 MB cache entry limit.
const MAX_UNIT_SORT_ROWS = 30000;
const getUnitOrder = unstable_cache(
  async (supermarketId: string, category: string | string[], preferredSMs: string[], place: string): Promise<string[]> => {
    const [cat, sub, leaf] = place.split('/');
    const rows = await prisma.discount.findMany({
      where: dealsWhere(new Date(), supermarketId, category, preferredSMs, cat ? { cat, sub: sub || undefined, leaf: leaf || undefined } : undefined),
      select: { id: true, productName: true, discountedPrice: true, description: true, category: true, product: { select: { name: true, unitInfo: true } } },
      orderBy: orderByFor('hot'),
      take: MAX_UNIT_SORT_ROWS,
    });
    return orderByUnit(rows.map((r) => ({ id: r.id, unit: cardUnitPrice(r), category: r.category })));
  },
  ['deals:unit-order:v2'],
  { tags: ['deals:default'], revalidate: 300 }
);

export async function getActiveDeals(
  limit = 20,
  offset = 0,
  supermarketId = 'all',
  // One department, or several (the personalized "Για σένα" rail asks for the
  // user's declared + learned categories in a single query).
  category: string | string[] = 'all',
  sortBy: SortBy = 'hot',
  preferredSMs?: string[],
  place?: DealPlace,
) {
  return await Sentry.withServerActionInstrumentation('getActiveDeals', { recordResponse: true }, async () => {
    try {
      if (!place && supermarketId === 'all' && category === 'all' && offset === 0 && sortBy === 'hot' && (!preferredSMs || preferredSMs.length === 0)) {
        return await getDefaultDeals(limit);
      }

      if (sortBy === 'unit_asc') {
        const order = await getUnitOrder(supermarketId, category, preferredSMs ?? [], placeKey(place));
        const ids = order.slice(offset, offset + limit);
        const rows = ids.length
          ? await prisma.discount.findMany({ where: { id: { in: ids } }, include: { store: true, leaflet: true, product: true } })
          : [];
        const byId = new Map(rows.map((r) => [r.id, r]));
        return { deals: ids.map((id) => byId.get(id)).filter((r): r is (typeof rows)[number] => r != null), total: order.length };
      }

      const now = new Date();
      const where = dealsWhere(now, supermarketId, category, preferredSMs, place);

      const [deals, total] = await Promise.all([
        prisma.discount.findMany({
          where,
          include: { store: true, leaflet: true, product: true },
          orderBy: orderByFor(sortBy),
          take: limit,
          skip: offset,
        }),
        prisma.discount.count({ where })
      ]);

      return { deals, total };
    } catch (error) {
      Sentry.captureException(error);
      console.error('Error fetching active deals:', error);
      throw new Error('Failed to fetch active deals');
    }
  });
}

// ── «Για σένα» pools (W4b, 2026-09-16) ──────────────────────────────────────
// The rail ranks in the browser (lib/personal-feed), but the POOLS it ranks
// are not personal: they are "the hottest offers in these departments", and
// optionally "…at these chains". Shoppers share departments, so caching the
// pools turns a per-visit query into a per-five-minutes one, while the
// ranking stays per-device. Keys are sorted so {γάλα, καφές} and
// {καφές, γάλα} are one entry.
const getPersonalPoolCached = unstable_cache(
  async (catsKey: string, storesKey: string, limit: number) => {
    const now = new Date();
    const where: any = activePublicDealWhere(now);
    const cats = catsKey ? catsKey.split('\u0000') : [];
    if (cats.length > 0) where.category = { in: cats };
    const stores = storesKey ? storesKey.split('\u0000') : [];
    if (stores.length > 0) where.supermarket = { in: stores };

    const deals = await prisma.discount.findMany({
      where,
      include: { store: true, leaflet: true, product: true },
      orderBy: orderByFor('hot'),
      take: limit,
    });
    return { deals, total: deals.length };
  },
  ['deals:personal-pool'],
  { tags: ['deals:default'], revalidate: 300 }
);

/**
 * Hot offers inside a set of departments, optionally narrowed to a set of
 * chains. Cached per (departments, chains) — see the note above.
 */
export async function getPersonalPool(
  categories: string[],
  supermarkets: string[] = [],
  limit = 30
) {
  return await Sentry.withServerActionInstrumentation('getPersonalPool', { recordResponse: false }, async () => {
    try {
      const cats = [...new Set(categories.filter(Boolean))].sort().slice(0, 8);
      const stores = [...new Set(supermarkets.filter(Boolean))].sort().slice(0, 10);
      const capped = Math.min(Math.max(1, limit), 60);
      return await getPersonalPoolCached(cats.join('\u0000'), stores.join('\u0000'), capped);
    } catch (error) {
      Sentry.captureException(error);
      console.error('Error fetching personal pool:', error);
      return { deals: [], total: 0 };
    }
  });
}

// Chain diversity for the homepage rail — sized for the 20-item two-row
// carousel (cap 3 × ~7 chains ≈ 20; the fill loop covers any shortfall).
const PER_CHAIN_CAP = 3;

const getTopDealsCached = unstable_cache(
  async (limit: number) => {
    const now = new Date();
    const featured = await prisma.discount.findMany({
      where: withPublicDealVisibility({
        isActive: true,
        isFeatured: true,
        OR: [{ featuredUntil: null }, { featuredUntil: { gt: now } }],
        validUntil: { gt: now },
      }),
      include: { store: true, leaflet: true, product: true },
      orderBy: { createdAt: 'desc' },
      take: 2,
    });

    // Pool ranked by hotScore (KVI/brand/mechanic + clicks + recency), not raw
    // %. This frees the widget from the ~5% of deals that carry a discountPercent
    // (previously Kritikos+AB only) so all chains can surface here.
    const pool = await prisma.discount.findMany({
      where: withPublicDealVisibility({
        isActive: true,
        validUntil: { gt: now },
        id: { notIn: featured.map(f => f.id) },
      }),
      include: { store: true, leaflet: true, product: true },
      orderBy: [{ hotScore: 'desc' }, { validUntil: 'asc' }, { id: 'asc' }],
      take: 80,
    });

    // For every pooled product, also fetch its rows at OTHER chains — a
    // cheaper chain's row for the identical item often ranks far below the
    // pool's hotScore floor (no % badge → less boost), and the cross-chain
    // collapse can only pick a cheaper sibling it can see.
    const pids = Array.from(
      new Set(pool.map((d) => d.productId).filter((x): x is string => !!x))
    );
    const siblings = pids.length
      ? await prisma.discount.findMany({
          where: withPublicDealVisibility({
            isActive: true,
            validUntil: { gt: now },
            productId: { in: pids },
            id: { notIn: [...featured.map((f) => f.id), ...pool.map((p) => p.id)] },
          }),
          include: { store: true, leaflet: true, product: true },
        })
      : [];

    // Same product can hold one row per source (web+leaflet), and catalog
    // dupes can hold the same name under two productIds — show one card.
    // Stable partition: offers with >24h of life lead; a carousel headlining
    // "Λήγει σήμερα" sells urgency but dies on the user the same evening.
    // Siblings append AFTER the pool so slot positions follow hotScore rank.
    const dayAway = now.getTime() + 24 * 3600_000;
    // Family cap (lib/deal-family): one Έλμα gum, one Coca-Cola pack — a
    // 20-slot showcase must show breadth, not three sizes of one thing.
    const deduped = capPerFamily(dedupeDeals([...pool, ...siblings], { crossChain: true }));
    const ordered = [
      ...deduped.filter((d) => d.validUntil.getTime() > dayAway),
      ...deduped.filter((d) => d.validUntil.getTime() <= dayAway),
    ];

    const need = limit - featured.length;
    const perChain = new Map<string, number>();
    const picked: typeof ordered = [];
    for (const d of ordered) {
      if (picked.length >= need) break;
      const used = perChain.get(d.supermarket) || 0;
      if (used >= PER_CHAIN_CAP) continue;
      perChain.set(d.supermarket, used + 1);
      picked.push(d);
    }
    if (picked.length < need) {
      const fill = ordered.filter((d) => !picked.includes(d)).slice(0, need - picked.length);
      picked.push(...fill);
    }
    return [...featured, ...picked];
  },
  ['deals:top'],
  { tags: ['deals:default'], revalidate: 300 }
);

export async function getTopDeals(limit = 10) {
  try {
    return await getTopDealsCached(limit);
  } catch (error) {
    Sentry.captureException(error);
    return [];
  }
}

const getEndingSoonCached = unstable_cache(
  async (limit: number) => {
    const now = new Date();
    const in7Days = new Date(now.getTime() + 7 * 86400000); // Expanded to 7 days so our new data shows

    const featured = await prisma.discount.findMany({
      where: withPublicDealVisibility({
        isActive: true,
        isFeatured: true,
        OR: [{ featuredUntil: null }, { featuredUntil: { gt: now } }],
        validUntil: { gt: now },
      }),
      include: { store: true, leaflet: true, product: true },
      orderBy: { createdAt: 'desc' },
      take: 2,
    });

    const deals = await prisma.discount.findMany({
      where: withPublicDealVisibility({
        isActive: true,
        validUntil: { gt: now, lte: in7Days },
        id: { notIn: featured.map(f => f.id) }
      }),
      include: { store: true, leaflet: true, product: true },
      orderBy: { validUntil: 'asc' },
      take: limit - featured.length,
    });
    return [...featured, ...deals];
  },
  ['deals:ending-soon'],
  { tags: ['deals:default'], revalidate: 300 }
);

export async function getEndingSoonDeals(limit = 10) {
  try {
    return await getEndingSoonCached(limit);
  } catch (error) {
    Sentry.captureException(error);
    return [];
  }
}

// «Τα βασικά της εβδομάδας» (lib/weekly-essentials): per staple, the best value
// RECOGNISED offer (a product sold at 2+ chains, or from a brand with products
// at 3+ chains), per kilo/litre/piece. The pick is made inside the shopper's
// stores when they chose «μόνο τα δικά μου» (`chains`), never by filtering a
// global list afterwards.
// Reads only the staple departments and matches names in JS: Postgres ILIKE is
// accent-sensitive (γάλα ≠ γαλα), the regexes are not.
const ESSENTIAL_DEPARTMENTS = Array.from(new Set(ESSENTIALS.flatMap((e) => e.departments)));

// Every active offer that is some staple, with how well known its product is.
// One cache entry for everybody (a few hundred rows); picks are cheap pure JS.
const getEssentialCandidates = unstable_cache(
  async () => {
    const now = new Date();
    const all = await prisma.discount.findMany({
      where: activePublicDealWhere(now, { category: { in: ESSENTIAL_DEPARTMENTS } }),
      select: {
        id: true, productId: true, productName: true, category: true, discountedPrice: true,
        supermarket: true, hotScore: true, comparisonCount: true, product: { select: { brand: true } },
      },
    });
    const rows = all.filter((r) => ESSENTIALS.some((e) => matchesEssential(e, r.productName, r.category)));
    if (rows.length === 0) return [];

    // Chains whose catalogue holds this very product …
    const productIds = [...new Set(rows.map((r) => r.productId).filter((x): x is string => !!x))];
    const perProduct = new Map<string, number>();
    if (productIds.length > 0) {
      const found = await prisma.$queryRaw<{ id: string; n: number }[]>`
        select product_id::text as id, count(distinct supermarket)::int as n
        from chain_product_mappings where product_id = any(${productIds}::uuid[]) group by 1`;
      for (const f of found) perProduct.set(f.id, f.n);
    }
    // … and chains that sell ANY product of its brand.
    const brands = [...new Set(rows.map((r) => r.product?.brand).filter((x): x is string => !!x))];
    const perBrand = new Map<string, Set<string>>();
    if (brands.length > 0) {
      const found = await prisma.$queryRaw<{ brand: string; supermarket: string }[]>`
        select distinct p.brand, m.supermarket
        from products p join chain_product_mappings m on m.product_id = p.id
        where p.brand = any(${brands}::text[])`;
      for (const f of found) {
        const key = normalizeName(f.brand);
        if (!perBrand.has(key)) perBrand.set(key, new Set());
        perBrand.get(key)!.add(f.supermarket);
      }
    }
    return rows.map((r) => {
      const recognition: Recognition = {
        productChains: r.productId ? perProduct.get(r.productId) ?? 0 : 0,
        brandChains: r.product?.brand ? perBrand.get(normalizeName(r.product.brand))?.size ?? 0 : 0,
        comparisonCount: r.comparisonCount ?? 0,
      };
      return {
        id: r.id, productName: r.productName, category: r.category, discountedPrice: r.discountedPrice,
        supermarket: r.supermarket, hotScore: r.hotScore, recognition,
      };
    });
  },
  ['deals:essential-candidates:v1'],
  { tags: ['deals:default'], revalidate: 300 }
);

// One cache entry per set of stores (key = sorted chain ids, '' = every chain).
const getWeeklyEssentialsFor = unstable_cache(
  async (key: string, limit: number) => {
    const allow = key ? new Set(key.split(',')) : null;
    const picks = pickEssentials(await getEssentialCandidates(), ESSENTIALS, { allow }).slice(0, limit);
    if (picks.length === 0) return [];

    const full = await prisma.discount.findMany({
      where: { id: { in: picks.map((p) => p.deal.id) } },
      include: { store: true, leaflet: true, product: true },
    });
    const byId = new Map(full.map((d) => [d.id, d]));
    return picks.flatMap((p) => {
      const d = byId.get(p.deal.id);
      if (!d) return [];
      return [{ ...d, essential: { id: p.id, label: p.label, chainCount: p.chainCount } }];
    });
  },
  ['deals:essentials:v2'],
  { tags: ['deals:default'], revalidate: 300 }
);

// chains: the shopper's stores when «μόνο τα δικά μου» is on (omit = all chains).
export async function getWeeklyEssentials(opts: { chains?: string[]; limit?: number } = {}) {
  try {
    const key = [...new Set(opts.chains ?? [])].sort().join(',');
    return await getWeeklyEssentialsFor(key, opts.limit ?? 12);
  } catch (error) {
    Sentry.captureException(error);
    return [];
  }
}
