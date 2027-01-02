'use server';

import prisma from '@/lib/prisma';
import { dedupeDeals } from '@/lib/dedupe-deals';
import { capPerFamily } from '@/lib/deal-family';
import { activePublicDealWhere, knownStores, withPublicDealVisibility } from '@/lib/public-deal-filters';
import { ESSENTIALS, essentialContenders, makerKey, makersInName, matchesEssential, pickEssentials, type Recognition } from '@/lib/weekly-essentials';
import { CARD_COLUMNS, LIST_COLUMNS, cardUnitPrice } from '@/lib/api/deal-card';
import { filed, offerCategory } from '@/lib/display-category';
import { orderByUnit } from '@/lib/unit-sort';
import { byEndAt, endsSoon, loadLiveOffers, type LiveOffer } from '@/lib/live-offers';
import { balanceByChain } from '@/lib/feed-sections';
import { inDepartments } from '@/lib/shelf-department';
import { sharedList } from '@/lib/shared-list';
import { DEPARTMENTS } from '@/lib/categories';
import { TOO_MANY_CALLS, tooManyCalls } from '@/lib/action-limit';
import { isBrowsePath } from '@/lib/browse-tree';

// The most one page can hold, here and in /api/v1/deals.
const MAX_PAGE = 60;
const MAX_OFFSET = 20_000; // above the whole live set

// The plain hot list, once, as long as one page can be: every shorter page of it
// is a part of this one. Until 2026-12-25 each page size was a list of its own,
// and only the one of 24 was ready before the first visitor (lib/warm-lists).
const getDefaultDeals = sharedList(
  'deals-default:v3',
  async () => {
    const now = new Date();
    const where = activePublicDealWhere(now);

    const [deals, total] = await Promise.all([
      prisma.discount.findMany({
        where,
        select: LIST_COLUMNS,
        // Default sort = fylladio-style hotness (KVI/brand/mechanic + clicks +
        // verdict + recency). id last = fully deterministic pagination.
        orderBy: [{ hotScore: 'desc' }, { validUntil: 'asc' }, { id: 'asc' }],
        take: MAX_PAGE
      }),
      prisma.discount.count({ where }),
    ]);
    return { deals: filed(deals), total };
  },
  { warmed: true },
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

/** `stores`, `departments`: empty = every one. */
function dealsWhere(now: Date, stores: string[], departments: string[], place?: DealPlace) {
  const where: any = activePublicDealWhere(now);
  if (place) {
    where.product = { is: { browseCat: place.cat, ...(place.sub ? { browseSub: place.sub } : {}), ...(place.leaf ? { browseLeaf: place.leaf } : {}) } };
  }
  if (stores.length > 0) where.supermarket = { in: stores };
  return departments.length > 0 ? inDepartments(where, departments) : where;
}

// «Φθηνότερο ανά κιλό» (persona round 6, Κώστας). The unit price comes from the
// name and size text in code (lib/pack-info), so SQL cannot sort by it: the
// whole filtered set is ordered once (lib/unit-sort, the card's own €/κιλό)
// and kept per filter; each page then loads its rows by id.
// Above every active offer (15.428 on 2026-12-10): at 8000 the count read
// «8.000 προσφορές» against 15.428 on Αρχική (Νίκος, Ελένη, round 7). Only the
// ids are cached (~30 B each), well under the 2 MB cache entry limit.
const MAX_UNIT_SORT_ROWS = 30000;
const getUnitOrder = sharedList(
  'deals-unit-order:v7',
  async (stores: string[], departments: string[], place: string): Promise<string[]> => {
    const [cat, sub, leaf] = place.split('/');
    const rows = await prisma.discount.findMany({
      where: dealsWhere(new Date(), stores, departments, cat ? { cat, sub: sub || undefined, leaf: leaf || undefined } : undefined),
      select: {
        id: true, productName: true, discountedPrice: true, description: true, category: true,
        product: { select: { name: true, unitInfo: true, browseCat: true, browseSub: true } },
      },
      orderBy: orderByFor('hot'),
      take: MAX_UNIT_SORT_ROWS,
    });
    return orderByUnit(rows.map((r) => ({ id: r.id, unit: cardUnitPrice(r), category: offerCategory(r) })));
  },
);

// The browser calls these actions too, with whatever it likes. Departments, as the stores
// (knownStores): only ours, each once, in one order, because they are part of a list's key.
const knownDepartments = (asked: unknown): string[] =>
  [...new Set([asked].flat())].filter((c): c is string => (DEPARTMENTS as readonly unknown[]).includes(c)).sort().slice(0, 8);
const within = (value: unknown, min: number, max: number) => Math.min(Math.max(Math.trunc(Number(value)) || min, min), max);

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
    if (await tooManyCalls('list')) throw new Error(TOO_MANY_CALLS);
    try {
      const take = within(limit, 1, MAX_PAGE);
      const skip = within(offset, 0, MAX_OFFSET);
      const asked = supermarketId !== 'all' ? [supermarketId] : Array.isArray(preferredSMs) ? preferredSMs : [];
      const stores = knownStores(asked);
      if (asked.length > 0 && stores.length === 0) return { deals: [], total: 0 };
      const departments = category === 'all' ? [] : knownDepartments(category);
      if (category !== 'all' && departments.length === 0) return { deals: [], total: 0 };
      if (place && !isBrowsePath(place.cat, place.sub, place.leaf)) return { deals: [], total: 0 };

      if (!place && category === 'all' && sortBy === 'hot' && stores.length === 0 && skip + take <= MAX_PAGE) {
        const { deals, total } = await getDefaultDeals();
        return { deals: deals.slice(skip, skip + take), total };
      }

      if (sortBy === 'unit_asc') {
        const order = await getUnitOrder(stores, departments, placeKey(place));
        const ids = order.slice(skip, skip + take);
        const rows = ids.length
          ? await prisma.discount.findMany({ where: { id: { in: ids } }, select: LIST_COLUMNS })
          : [];
        const byId = new Map(filed(rows).map((r) => [r.id, r]));
        return { deals: ids.map((id) => byId.get(id)).filter((r): r is (typeof rows)[number] => r != null), total: order.length };
      }

      const now = new Date();
      const where = dealsWhere(now, stores, departments, place);

      const [deals, total] = await Promise.all([
        prisma.discount.findMany({
          where,
          select: LIST_COLUMNS,
          orderBy: orderByFor(sortBy),
          take,
          skip,
        }),
        prisma.discount.count({ where })
      ]);

      return { deals: filed(deals), total };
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
// pools turns a per-visit query into a per-import one, while the
// ranking stays per-device. Keys are sorted so {γάλα, καφές} and
// {καφές, γάλα} are one entry.
const getPersonalPoolCached = sharedList(
  'deals-personal-pool:v4',
  async (catsKey: string, storesKey: string) => {
    const now = new Date();
    const cats = catsKey ? catsKey.split('\u0000') : [];
    const where: any = cats.length > 0 ? inDepartments(activePublicDealWhere(now), cats) : activePublicDealWhere(now);
    const stores = storesKey ? storesKey.split('\u0000') : [];
    if (stores.length > 0) where.supermarket = { in: stores };

    const deals = await prisma.discount.findMany({
      where,
      select: LIST_COLUMNS,
      orderBy: orderByFor('hot'),
      take: MAX_PAGE,
    });
    return filed(deals);
  },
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
    if (!Array.isArray(categories) || !Array.isArray(supermarkets) || await tooManyCalls('pool')) return { deals: [], total: 0 };
    try {
      const cats = knownDepartments(categories);
      if (categories.length > 0 && cats.length === 0) return { deals: [], total: 0 };
      const stores = knownStores(supermarkets);
      if (supermarkets.length > 0 && stores.length === 0) return { deals: [], total: 0 };
      // One list for every length asked for.
      const deals = (await getPersonalPoolCached(cats.join('\u0000'), stores.join('\u0000'))).slice(0, within(limit, 1, MAX_PAGE));
      return { deals, total: deals.length };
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

const getTopDealsCached = sharedList(
  'deals-top:v3',
  async (limit: number) => {
    const now = new Date();
    const featured = await prisma.discount.findMany({
      where: withPublicDealVisibility({
        isActive: true,
        isFeatured: true,
        OR: [{ featuredUntil: null }, { featuredUntil: { gt: now } }],
        validUntil: { gt: now },
      }),
      select: LIST_COLUMNS,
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
      select: LIST_COLUMNS,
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
          select: LIST_COLUMNS,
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
    return filed([...featured, ...picked]);
  },
  { warmed: true },
);

export async function getTopDeals(limit = 10) {
  try {
    return await getTopDealsCached(within(limit, 1, MAX_PAGE));
  } catch (error) {
    Sentry.captureException(error);
    return [];
  }
}

const getEndingSoonCached = sharedList(
  'deals-ending-soon:v5',
  async (limit: number) => {
    const now = new Date();

    const featured = await prisma.discount.findMany({
      where: withPublicDealVisibility({
        isActive: true,
        isFeatured: true,
        OR: [{ featuredUntil: null }, { featuredUntil: { gt: now } }],
        validUntil: { gt: now },
      }),
      select: LIST_COLUMNS,
      orderBy: { createdAt: 'desc' },
      take: 2,
    });

    // The same choice as the app's row (get-feed): the stores' own dates, groceries first.
    const soon = (await loadLiveOffers()).filter((r) => endsSoon(r, now.getTime()) && !featured.some((f) => f.id === r.id)).sort(byEndAt(now.getTime()));
    const ids = balanceByChain(soon, PER_CHAIN_CAP, 2).slice(0, limit - featured.length).map((r) => r.id);
    const deals = await prisma.discount.findMany({
      where: activePublicDealWhere(now, { id: { in: ids } }),
      select: LIST_COLUMNS,
    });
    return filed([...featured, ...deals.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))]);
  },
  { warmed: true },
);

export async function getEndingSoonDeals(limit = 10) {
  try {
    return await getEndingSoonCached(within(limit, 1, MAX_PAGE));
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

// The offers that can be somebody's pick, with how well known each product is
// and its card: one list for everybody (~250 rows), whatever stores the shopper
// has. Nothing is read from the database when the app opens (actions/get-feed).
const getEssentialCandidates = sharedList(
  'essential-candidates:v6',
  async () => {
    const all = (await loadLiveOffers()).filter((r) => ESSENTIAL_DEPARTMENTS.includes(r.category));
    const shelfOf = (r: LiveOffer) => (r.browseCat ? [r.browseCat, r.browseSub, r.browseLeaf].filter(Boolean).join('/') : null);
    const rows = all.filter((r) => ESSENTIALS.some((e) => matchesEssential(e, r.productName, r.category, shelfOf(r))));
    if (rows.length === 0) return { contenders: [], cards: [] };

    // Chains whose catalogue holds this very product …
    const productIds = [...new Set(rows.map((r) => r.productId).filter((x): x is string => !!x))];
    const perProduct = new Map<string, number>();
    if (productIds.length > 0) {
      const found = await prisma.$queryRaw<{ id: string; n: number }[]>`
        select product_id::text as id, count(distinct supermarket)::int as n
        from chain_product_mappings where product_id = any(${productIds}::uuid[]) group by product_id`;
      for (const f of found) perProduct.set(f.id, f.n);
    }
    // … and chains that sell ANY product of its maker: the brand on record, else the one the
    // name gives. The translate() is makerKey() in SQL.
    const makersOf = (r: LiveOffer) => (r.brand ? [makerKey(r.brand)] : makersInName(r.productName));
    const makers = [...new Set(rows.flatMap(makersOf))];
    const perMaker = new Map((await prisma.$queryRaw<{ maker: string; n: number }[]>`
      select maker, count(distinct supermarket)::int as n from (
        select m.supermarket, translate(upper(p.brand), 'ΆΈΉΊΌΎΏΪΫÉÈÊÁÀÂÄÓÒÔÖÚÙÛÜÍÌÎÏÇÑ -.,''’&!+/()®™', 'ΑΕΗΙΟΥΩΙΥEEEAAAAOOOOUUUUIIIICN') as maker
        from products p join chain_product_mappings m on m.product_id = p.id
        where p.brand is not null) b
      where maker = any(${makers}::text[]) group by maker`).map((f) => [f.maker, f.n]));
    const contenders = essentialContenders(rows.map((r) => {
      const recognition: Recognition = {
        productChains: r.productId ? perProduct.get(r.productId) ?? 0 : 0,
        brandChains: Math.max(0, ...makersOf(r).map((m) => perMaker.get(m) ?? 0)),
        comparisonCount: r.comparisonCount,
      };
      return {
        id: r.id, productName: r.productName, category: r.category, discountedPrice: r.discountedPrice,
        supermarket: r.supermarket, hotScore: r.hotScore, recognition, description: r.description, shelf: shelfOf(r),
      };
    }));
    const cards = await prisma.discount.findMany({
      where: activePublicDealWhere(new Date(), { id: { in: contenders.map((c) => c.id) } }), select: CARD_COLUMNS,
    });
    return { contenders, cards };
  },
  { warmed: true, inMemory: true },
);

// chains: the shopper's stores when «μόνο τα δικά μου» is on (omit = all chains).
// forPage: the answer becomes part of a page kept as HTML (sharedList's `stored`).
export async function getWeeklyEssentials(opts: { chains?: string[]; limit?: number; forPage?: boolean } = {}) {
  try {
    const allow = opts.chains?.length ? new Set(opts.chains) : null;
    const { contenders, cards } = await (opts.forPage ? getEssentialCandidates.stored() : getEssentialCandidates());
    const byId = new Map(cards.map((d) => [d.id, d]));
    return pickEssentials(contenders, ESSENTIALS, { allow }).slice(0, opts.limit ?? 12).flatMap((p) => {
      const d = byId.get(p.deal.id);
      return d ? [{ ...d, essential: { id: p.id, label: p.label, chainCount: p.chainCount } }] : [];
    });
  } catch (error) {
    Sentry.captureException(error);
    return [];
  }
}
