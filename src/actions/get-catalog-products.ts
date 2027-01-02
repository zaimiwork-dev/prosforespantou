'use server';

import prisma from '@/lib/prisma';
import * as Sentry from '@sentry/nextjs';
import { unstable_cache } from 'next/cache';
import { z } from 'zod';
import { recallCatalogSearch, rankCatalogRows, searchedAsShown } from '@/lib/catalog-search';
import { onceAtATime } from '@/lib/in-flight';
import { loadFreshShelfChains } from '@/lib/feed-freshness';
import { activePublicDealWhere } from '@/lib/public-deal-filters';
import { departmentOf, inDepartments } from '@/lib/shelf-department';
import { getDealCounts } from '@/actions/get-deal-counts';
import { RETIRED_SUPERMARKET_IDS } from '@/lib/constants';
import { SHELF_LAST_SEEN_MAX_AGE_DAYS } from '@/lib/shelf-comparison';
import { loadItemPrices } from '@/lib/list-prices';
import { shownSize, storedSize } from '@/lib/pack-info';
import { tooManyCalls } from '@/lib/action-limit';

// Browse the FULL catalog (every Product we hold), not just offers. Current
// offers rank first; non-offer products remain available for deeper browsing /
// search but stay price-silent. This is the resilience payoff: the catalog + its
// self-hosted images live in our DB, so it browses even when a chain blocks us.

const InputSchema = z.object({
  search: z.string().max(120).optional().default(''),
  limit: z.number().int().min(1).max(48).optional().default(24),
  offset: z.number().int().min(0).max(20_000).optional().default(0),
  mode: z.enum(['catalog', 'offers']).optional().default('catalog'),
  // 'withImage' (default) hides the long tail of image-less catalog rows so the
  // grid looks like a real store; 'all' shows everything.
  scope: z.enum(['withImage', 'all']).optional().default('withImage'),
  category: z.string().max(80).optional().default('all'),
  supermarket: z.string().max(40).optional().default('all'),
  // The app's «Μόνο τα καταστήματά μου» (round 2, 2026-12-03): only products
  // these stores sell, with their offers / regular prices / items.
  chains: z.array(z.string().regex(/^[a-z]{2,20}$/)).max(10).optional(),
  // «Όλα τα προϊόντα» (lib/browse-tree, 2026-12-11): one group / subgroup /
  // third level of the tree, without a search.
  browse: z.object({
    cat: z.string().regex(/^[a-z]{2,20}$/),
    sub: z.string().regex(/^[a-z]{2,20}$/).optional(),
    leaf: z.string().regex(/^[a-z]{2,20}$/).optional(),
  }).optional(),
  // Also say which products without an offer of their own are on offer at another store.
  elsewhere: z.boolean().optional().default(false),
});

// Products a search ranks: the same for every page. It used to grow with the
// offset, and the newcomers moved the rows between pages.
const SEARCH_CANDIDATES = 700;

export type CatalogProduct = {
  id: string;
  name: string;
  brand: string | null;
  unitInfo: string | null;
  imageUrl: string | null;
  supermarket: string | null;
  offer: null | {
    id: string;
    supermarket: string | null;
    discountedPrice: number;
    originalPrice: number | null;
    category: string;
    description: string | null;
    priceVerdict: string | null;
    offerType: string | null;
    productName: string;
    imageUrl: string | null;
    validFrom: Date | string | null;
    validUntil: Date | string | null;
    datesFromSource?: boolean;
    updatedAt?: Date | string | null;
    discountPercent: number | null;
    hotScore?: number | null;
    productId: string | null;
    // The store item the offer is for: the tile opens THIS item (round 6: a
    // product holding two Σκλαβενίτης items showed one's offer, opened the other).
    chainItemcode?: string | null;
  };
  // Last-known normal shelf price for products with NO current offer (owner
  // decision 2026-07-06: catalog tiles show a real price + the date we saw it,
  // not a bare "Κατάλογος" label). No freshness cutoff here — the printed
  // date carries the honesty; comparison rows (shelf-comparison.ts) are the
  // strict-freshness surface.
  shelf: null | { price: number; recordedAt: string; supermarket: string; code?: string | null };
  // The store item the tile stands for (owner 2026-12-02: every catalogue item
  // opens a page with its prices at each store and «Ειδοποίησέ με», on offer or
  // not) → /item/<chain>/<code>. null only for a product with no store item.
  item: null | { chain: string; code: string };
  // No offer on this record, but the same product is on offer at another store (`elsewhere`).
  elsewhere?: { price: number; supermarket: string; offerId: string };
};

// How many products with a photo we hold, in all and per store. Counting them
// (91,000 rows, twice, per store) on every visit made /catalog wait 5-38 s for
// a number that moves by a few a day. Kept for 6 hours and refreshed in the
// background: not tied to price updates, so nobody ever waits for it.
const catalogTotals = unstable_cache(
  () => onceAtATime('catalog-totals', async () => {
    // Same rule as the store filter in getCatalogProducts: first surfaced there OR sold there.
    const rows = await prisma.$queryRaw<{ supermarket: string | null; n: number }[]>`
      WITH listed AS MATERIALIZED (
        SELECT id, supermarket FROM products WHERE image_url IS NOT NULL AND merged_into IS NULL
      )
      SELECT supermarket, count(*)::int AS n FROM (
        SELECT id, supermarket FROM listed WHERE supermarket IS NOT NULL
        UNION
        SELECT l.id, m.supermarket FROM listed l JOIN chain_product_mappings m ON m.product_id = l.id
      ) x GROUP BY supermarket
      UNION ALL
      SELECT NULL, count(*)::int FROM listed`;
    const bySupermarket: Record<string, number> = {};
    let total = 0;
    for (const r of rows) if (r.supermarket) bySupermarket[r.supermarket] = r.n; else total = r.n;
    return { total, bySupermarket };
  }),
  ['catalog-totals:v1'],
  { revalidate: 6 * 3600 },
);

function compactWhere(parts: any[]) {
  return parts.length ? { AND: parts } : {};
}

function mapRows(rows: any[]): CatalogProduct[] {
  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    brand: p.brand,
    unitInfo: storedSize(p.unitInfo) && shownSize(p.name, p.unitInfo),
    imageUrl: p.imageUrl,
    supermarket: p.supermarket,
    offer: p.discounts[0] ? { ...p.discounts[0], category: departmentOf(p.browseCat, p.browseSub, p.discounts[0].category) } : null,
    shelf: null,
    item: null,
  }));
}

// The store item each tile opens: the mapping at the chain whose price the
// tile shows (offer, else shelf), else the product's first-seen chain, else any
// live store. One query per page.
async function attachItems(products: CatalogProduct[], chains?: string[]): Promise<CatalogProduct[]> {
  const ids = products.map((p) => p.id);
  if (ids.length === 0) return products;
  const maps = await prisma.chainProductMapping.findMany({
    where: { productId: { in: ids }, supermarket: chains?.length ? { in: chains } : { notIn: [...RETIRED_SUPERMARKET_IDS] } },
    select: { productId: true, supermarket: true, chainItemcode: true },
  });
  const byProduct = new Map<string, { supermarket: string; chainItemcode: string }[]>();
  for (const m of maps) {
    const list = byProduct.get(m.productId) ?? [];
    list.push(m);
    byProduct.set(m.productId, list);
  }
  for (const p of products) {
    const list = byProduct.get(p.id);
    if (!list || list.length === 0) continue;
    const want = p.offer?.supermarket ?? p.shelf?.supermarket ?? p.supermarket;
    // The exact item whose price the tile shows, when there are two at one store.
    const wantCode = p.offer ? p.offer.chainItemcode : p.shelf?.code;
    const pick = (wantCode && list.find((m) => m.supermarket === want && m.chainItemcode === wantCode))
      ?? list.find((m) => m.supermarket === want) ?? list[0];
    if (pick.chainItemcode) p.item = { chain: pick.supermarket, code: pick.chainItemcode };
  }
  return products;
}

// Still no price: the item's confirmed links at other stores (lib/list-prices
// loadItemPrices — the same rows its product page shows). Search said «Δεν
// έχουμε σημερινή τιμή» for a milk whose page showed 1,82 € at ΑΒ (round 4).
// `elsewhere`: also the lowest offer another store has on the same product. A row said «Δεν είναι
// σε προσφορά» for a Sensodyne whose own page showed it on offer at Σκλαβενίτης (persona test r11,
// Δέσποινα; 12 of 61 such rows, 2027-01-01).
async function attachLinkedPrices(products: CatalogProduct[], chains?: string[], elsewhere = false): Promise<CatalogProduct[]> {
  const need = products.filter((p) => !p.offer && (elsewhere || !p.shelf) && p.item);
  if (need.length === 0) return products;
  const prices = await loadItemPrices(prisma as never, need.map((p) => p.item!));
  // The date the tile prints: when that store's prices were last read (as on
  // the comparison sheet), not the moment of this visit.
  const readOn = await loadFreshShelfChains(prisma);
  for (const p of need) {
    const all = (prices[`${p.item!.chain}#${p.item!.code}`]?.points ?? [])
      .filter((x) => !chains?.length || chains.includes(x.chain))
      .sort((a, b) => a.price - b.price);
    const offer = elsewhere ? all.find((x) => x.kind === 'offer' && x.offerId) : undefined;
    if (offer) p.elsewhere = { price: offer.price, supermarket: offer.chain, offerId: offer.offerId! };
    const pts = all.filter((x) => x.kind === 'shelf' && readOn.has(x.chain));
    if (pts[0] && !p.shelf) p.shelf = { price: pts[0].price, recordedAt: readOn.get(pts[0].chain)!, supermarket: pts[0].chain };
  }
  return products;
}

// Fill `shelf` for the page's offer-less products: latest normal-shelf
// snapshot, preferring the product's own chain, else the newest overall.
// One indexed query per page (≤ page-size ids), latest row per (product,
// chain) via orderBy+distinct — same pattern ingestBaseline uses.
async function attachShelfPrices(products: CatalogProduct[], chains?: string[]): Promise<CatalogProduct[]> {
  const ids = products.filter((p) => !p.offer).map((p) => p.id);
  if (ids.length === 0) return products;

  const [snapshots, maps] = await Promise.all([
    prisma.priceSnapshot.findMany({
      // Retired stores (Κρητικός) keep their old rows; their prices are not today's.
      where: { productId: { in: ids }, kind: 'normal', supermarket: chains?.length ? { in: chains } : { notIn: [...RETIRED_SUPERMARKET_IDS] } },
      // No distinct: the newest CHANGE can be an old row the store no longer
      // lists while an older-changed row is still seen daily — pick by last seen.
      orderBy: { recordedAt: 'desc' },
      select: { productId: true, supermarket: true, chainItemcode: true, price: true, recordedAt: true, lastSeenAt: true },
    }),
    prisma.chainProductMapping.findMany({
      where: { productId: { in: ids } },
      select: { productId: true, supermarket: true, chainItemcode: true },
    }),
  ]);
  // Only a price from a store that has an item on this product, and from that
  // item when the row names one (round 6: a leftover record kept a code-less
  // July Μασούτης price after its Μασούτης item moved to the GTIN's record — the
  // tile said «Μασούτης 4,28 €» and opened a Σκλαβενίτης page).
  const mappedChain = new Set(maps.map((m) => `${m.productId}#${m.supermarket}`));
  const mappedItem = new Set(maps.map((m) => `${m.productId}#${m.supermarket}#${m.chainItemcode}`));

  const byProduct = new Map<string, { price: number; recordedAt: Date; supermarket: string; code: string | null }[]>();
  // Not seen lately = the store no longer lists it (lib/shelf-comparison).
  const cutoff = Date.now() - SHELF_LAST_SEEN_MAX_AGE_DAYS * 86400000;
  for (const s of snapshots) {
    if (!s.supermarket || !Number.isFinite(s.price) || s.price <= 0) continue;
    if ((s.lastSeenAt ?? s.recordedAt).getTime() < cutoff) continue;
    if (!mappedChain.has(`${s.productId}#${s.supermarket}`)) continue;
    if (s.chainItemcode && !mappedItem.has(`${s.productId}#${s.supermarket}#${s.chainItemcode}`)) continue;
    const list = byProduct.get(s.productId) ?? [];
    // A snapshot is written when the price CHANGES; the daily catalogue run
    // only moves lastSeenAt. The date to print is the last time we saw it.
    const seen = s.lastSeenAt ?? s.recordedAt;
    const same = list.find((x) => x.supermarket === s.supermarket);
    if (same) { if (seen > same.recordedAt) { same.price = s.price; same.recordedAt = seen; same.code = s.chainItemcode; } }
    else list.push({ price: s.price, recordedAt: seen, supermarket: s.supermarket, code: s.chainItemcode });
    byProduct.set(s.productId, list);
  }

  for (const p of products) {
    if (p.offer) continue;
    const list = byProduct.get(p.id);
    if (!list || list.length === 0) continue;
    const own = p.supermarket ? list.find((s) => s.supermarket === p.supermarket) : null;
    const pick = own ?? list.reduce((a, b) => (a.recordedAt >= b.recordedAt ? a : b));
    p.shelf = {
      price: pick.price,
      recordedAt: pick.recordedAt.toISOString(),
      supermarket: pick.supermarket,
      code: pick.code,
    };
  }
  return products;
}

// failed: the read went wrong; `total: 0` is then not «nothing found».
export async function getCatalogProducts(rawInput: unknown): Promise<{ products: CatalogProduct[]; total: number; searchedAs?: string | null; failed?: boolean }> {
  return await Sentry.withServerActionInstrumentation('getCatalogProducts', { recordResponse: true }, async () => {
    const parsed = InputSchema.safeParse(rawInput ?? {});
    if (!parsed.success) return { products: [], total: 0 };
    if (await tooManyCalls('catalog')) return { products: [], total: 0, failed: true };
    const { search, limit, offset, mode, scope, category, supermarket, chains, browse, elsewhere } = parsed.data;
    const now = new Date();

    const q = search.trim();
    // A record folded into its GTIN's Product (scripts/fold-onto-gtin) is kept
    // but never listed: its store items, offers and prices moved there.
    const baseParts: any[] = [{ mergedIntoId: null }];
    if (scope === 'withImage') baseParts.push({ imageUrl: { not: null } });
    if (mode === 'catalog' && supermarket && supermarket !== 'all') {
      // The store's own items, not only records it surfaced first (the legacy
      // `supermarket`): Bazaar listed 166 of its 3,121 products that way, and a
      // store item folded onto a GTIN Product first seen elsewhere vanished.
      baseParts.push({ OR: [{ supermarket }, { chainMappings: { some: { supermarket } } }] });
    }
    const currentOfferWhere: any = mode === 'offers' && category && category !== 'all'
      ? inDepartments(activePublicDealWhere(now), [category]) : activePublicDealWhere(now);
    if (supermarket && supermarket !== 'all') currentOfferWhere.supermarket = supermarket;
    else if (chains?.length) currentOfferWhere.supermarket = { in: chains };
    const filteredToOffers = mode === 'offers';

    try {
      const select = {
        id: true,
        name: true,
        brand: true,
        unitInfo: true,
        imageUrl: true,
        supermarket: true,
        updatedAt: true,
        browseCat: true,
        browseSub: true,
        browseLeaf: true,
        // Hottest CURRENT offer for this product, if any — the only price we
        // promote in the catalog.
        discounts: {
          where: currentOfferWhere,
          orderBy: [{ hotScore: 'desc' as const }, { discountedPrice: 'asc' as const }],
          take: 1,
          select: {
            id: true,
            supermarket: true,
            productName: true,
            discountedPrice: true,
            originalPrice: true,
            discountPercent: true,
            category: true,
            description: true,
            priceVerdict: true,
            offerType: true,
            imageUrl: true,
            validFrom: true,
            validUntil: true,
            // The catalog's ProductSheet feeds this trimmed object straight
            // into OfferDetails — without these two the honest-dates UI would
            // treat every catalog-opened offer as fabricated-date.
            datesFromSource: true,
            updatedAt: true,
            chainItemcode: true,
            hotScore: true,
            productId: true,
            comparisonCount: true,
          },
        },
      };

      if (q) {
        // One letter matches nothing in the ranking: do not read products to find that out.
        if (q.length < 2) return { products: [], total: 0 };
        const { ids, queries, searchedAs } = await recallCatalogSearch(q, { scope, mode, supermarket, chains, candidateLimit: SEARCH_CANDIDATES });
        if (ids.length === 0) return { products: [], total: 0 };

        const rows = await prisma.product.findMany({
          where: {
            id: { in: ids },
            ...(filteredToOffers ? { discounts: { some: currentOfferWhere } } : {}),
          },
          select,
        });
        const scored = rankCatalogRows(queries, rows as any[]);

        const onPage = scored.slice(offset, offset + limit);
        const page = onPage.map((x) => x.p);
        const strong = new Set(onPage.filter((x) => x.strong && !searchedAs).map((x) => x.p.id));
        const products = await attachLinkedPrices(await attachItems(await attachShelfPrices(mapRows(page), chains), chains), chains, elsewhere);
        return { products: products.map((p) => ({ ...p, strong: strong.has(p.id) })), total: scored.length, searchedAs: searchedAsShown(q, searchedAs) };
      }

      if (browse) {
        // Offers first (hottest first), then the rest with a photo A→Z, then
        // without one. Products are placed only while a store sells them
        // (scripts/backfill-browse), so every row has a price to show.
        const placed: any = { mergedIntoId: null, browseCat: browse.cat };
        if (browse.sub) placed.browseSub = browse.sub;
        if (browse.leaf) placed.browseLeaf = browse.leaf;
        if (chains?.length) placed.chainMappings = { some: { supermarket: { in: chains } } };
        const offerRows = await prisma.discount.findMany({
          where: { ...currentOfferWhere, product: placed },
          orderBy: [{ hotScore: 'desc' }, { discountedPrice: 'asc' }],
          select: { productId: true },
        });
        const offerIds = [...new Set(offerRows.map((r) => r.productId).filter((x): x is string => !!x))];
        const rest: any = { ...placed, discounts: { none: currentOfferWhere } };
        const withPhoto = { ...rest, imageUrl: { not: null } };
        const noPhoto = { ...rest, imageUrl: null };
        const [photoTotal, plainTotal] = await Promise.all([
          prisma.product.count({ where: withPhoto }),
          prisma.product.count({ where: noPhoto }),
        ]);
        const total = offerIds.length + photoTotal + plainTotal;
        const rows: any[] = [];
        let skip = offset;
        let take = limit;
        const pageIds = offerIds.slice(skip, skip + take);
        if (pageIds.length > 0) {
          const got = await prisma.product.findMany({ where: { id: { in: pageIds } }, select });
          const byId = new Map(got.map((p: any) => [p.id, p]));
          for (const id of pageIds) { const p = byId.get(id); if (p) rows.push(p); }
          take -= pageIds.length;
        }
        skip = Math.max(0, skip - offerIds.length);
        for (const [where, count] of [[withPhoto, photoTotal], [noPhoto, plainTotal]] as const) {
          if (take <= 0) break;
          if (skip >= count) { skip -= count; continue; }
          const got = await prisma.product.findMany({ where, select, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip, take });
          rows.push(...got);
          take -= got.length;
          skip = 0;
        }
        return { products: await attachLinkedPrices(await attachItems(await attachShelfPrices(mapRows(rows), chains), chains), chains, elsewhere), total };
      }

      const baseWhere = compactWhere(baseParts);
      if (!filteredToOffers) {
        const [rows, total] = await Promise.all([
          prisma.product.findMany({
            where: baseWhere,
            select,
            orderBy: { updatedAt: 'desc' },
            skip: offset,
            take: limit,
          }),
          scope === 'withImage'
            ? catalogTotals().then((t) => (!supermarket || supermarket === 'all' ? t.total : t.bySupermarket[supermarket] ?? 0))
            : prisma.product.count({ where: baseWhere }),
        ]);
        return { products: await attachLinkedPrices(await attachItems(await attachShelfPrices(mapRows(rows), chains), chains), chains), total };
      }

      const withOfferWhere = compactWhere([...baseParts, { discounts: { some: currentOfferWhere } }]);
      const offerTotal = await prisma.product.count({ where: withOfferWhere });
      const rows: any[] = [];
      if (offset < offerTotal) {
        // Hottest first within the page only: sorting all the rows so far and
        // then cutting showed the first page's products again on the second.
        const offerRows = await prisma.product.findMany({
          where: withOfferWhere,
          select,
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          skip: offset,
          take: limit,
        });
        offerRows.sort((a: any, b: any) => {
          const ah = a.discounts[0]?.hotScore ?? 0;
          const bh = b.discounts[0]?.hotScore ?? 0;
          if (bh !== ah) return bh - ah;
          return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
        });
        rows.push(...offerRows);
      }
      // offers-mode rows all carry an offer; attachShelfPrices no-ops cheaply.
      return { products: await attachLinkedPrices(await attachItems(await attachShelfPrices(mapRows(rows), chains), chains), chains), total: offerTotal };
    } catch (error) {
      Sentry.captureException(error);
      console.error('Error fetching catalog products:', error);
      return { products: [], total: 0, failed: true };
    }
  });
}

export async function getCatalogFacets(): Promise<{
  offerTotal: number;
  catalogTotal: number;
  bySupermarket: Record<string, number>;
  offerBySupermarket: Record<string, number>;
  byCategory: Record<string, number>;
}> {
  return await Sentry.withServerActionInstrumentation('getCatalogFacets', { recordResponse: true }, async () => {
    try {
      const [offers, products] = await Promise.all([getDealCounts(), catalogTotals()]);
      return {
        offerTotal: offers.total,
        catalogTotal: products.total,
        bySupermarket: products.bySupermarket,
        offerBySupermarket: offers.bySupermarket,
        byCategory: offers.byCategory,
      };
    } catch (error) {
      Sentry.captureException(error);
      console.error('Error fetching catalog facets:', error);
      return { offerTotal: 0, catalogTotal: 0, bySupermarket: {}, offerBySupermarket: {}, byCategory: {} };
    }
  });
}
