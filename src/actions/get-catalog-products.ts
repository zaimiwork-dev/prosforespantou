'use server';

import prisma from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { expandSearch, makeScorer, normalizeSearchText, lacksAskedFreeFrom } from '@/lib/search-rank';
import { correctQuery, parseQuery, vocabularyOf, type ParsedQuery } from '@/lib/search-query';
import { getSuggestIndex } from '@/actions/get-suggest-index';
import { activePublicDealWhere } from '@/lib/public-deal-filters';
import { RETIRED_SUPERMARKET_IDS } from '@/lib/constants';
import { SHELF_LAST_SEEN_MAX_AGE_DAYS } from '@/lib/shelf-comparison';
import { loadItemPrices } from '@/lib/list-prices';

// Browse the FULL catalog (every Product we hold), not just offers. Current
// offers rank first; non-offer products remain available for deeper browsing /
// search but stay price-silent. This is the resilience payoff: the catalog + its
// self-hosted images live in our DB, so it browses even when a chain blocks us.

const InputSchema = z.object({
  search: z.string().max(120).optional().default(''),
  limit: z.number().int().min(1).max(48).optional().default(24),
  offset: z.number().int().min(0).optional().default(0),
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
});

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
};

function compactWhere(parts: any[]) {
  return parts.length ? { AND: parts } : {};
}

function mapRows(rows: any[]): CatalogProduct[] {
  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    brand: p.brand,
    unitInfo: p.unitInfo,
    imageUrl: p.imageUrl,
    supermarket: p.supermarket,
    offer: p.discounts[0] ?? null,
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
    p.item = { chain: pick.supermarket, code: pick.chainItemcode };
  }
  return products;
}

// Still no price: the item's confirmed links at other stores (lib/list-prices
// loadItemPrices — the same rows its product page shows). Search said «Δεν
// έχουμε σημερινή τιμή» for a milk whose page showed 1,82 € at ΑΒ (round 4).
async function attachLinkedPrices(products: CatalogProduct[], chains?: string[]): Promise<CatalogProduct[]> {
  const need = products.filter((p) => !p.offer && !p.shelf && p.item);
  if (need.length === 0) return products;
  const prices = await loadItemPrices(prisma as never, need.map((p) => p.item!));
  const now = new Date().toISOString();
  for (const p of need) {
    const pts = (prices[`${p.item!.chain}#${p.item!.code}`]?.points ?? [])
      .filter((x) => x.kind === 'shelf' && (!chains?.length || chains.includes(x.chain)))
      .sort((a, b) => a.price - b.price);
    if (pts[0]) p.shelf = { price: pts[0].price, recordedAt: now, supermarket: pts[0].chain };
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
  // Not seen for a month = the store no longer lists it (lib/shelf-comparison).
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

export async function getCatalogProducts(rawInput: unknown): Promise<{ products: CatalogProduct[]; total: number }> {
  return await Sentry.withServerActionInstrumentation('getCatalogProducts', { recordResponse: true }, async () => {
    const parsed = InputSchema.safeParse(rawInput ?? {});
    if (!parsed.success) return { products: [], total: 0 };
    const { search, limit, offset, mode, scope, category, supermarket, chains, browse } = parsed.data;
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
    const currentOfferWhere: any = activePublicDealWhere(now);
    if (mode === 'offers' && category && category !== 'all') currentOfferWhere.category = category;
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
        // Cheapest CURRENT offer for this product, if any — the only price we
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
        const imageClause = scope === 'withImage'
          ? Prisma.sql`AND p.image_url IS NOT NULL`
          : Prisma.empty;
        const productSupermarketClause = mode === 'catalog' && supermarket && supermarket !== 'all'
          ? Prisma.sql`AND (p.supermarket = ${supermarket}
              OR EXISTS (SELECT 1 FROM chain_product_mappings sm WHERE sm.product_id = p.id AND sm.supermarket = ${supermarket}))`
          : Prisma.empty;
        const candidateLimit = Math.min(Math.max(offset + limit + 500, 700), 1800);
        // Final-sigma folding — see search-deals.ts / normalizeSearchText. The
        // spellings are already normalized (lib/search-query).
        const nameNorm = Prisma.sql`translate(unaccent(lower(p.name)), 'ς', 'σ')`;
        const brandNorm = Prisma.sql`translate(unaccent(lower(COALESCE(p.brand, ''))), 'ς', 'σ')`;
        const likeAny = (variants: string[]) => variants.slice(0, 12).map((v) => `%${v}%`);
        const barcode = /^\d{6,14}$/.test(q) ? Prisma.sql` OR COALESCE(p.barcode, '') LIKE ${'%' + q + '%'}` : Prisma.empty;
        const chainsClause = chains?.length
          ? Prisma.sql`AND EXISTS (SELECT 1 FROM chain_product_mappings m WHERE m.product_id = p.id AND m.supermarket = ANY (${chains}::text[]))`
          : Prisma.empty;

        // Several words, any order (lib/search-query, persona test 2026-12-02):
        // every word somewhere in the name or brand ('all'), or any word as the
        // fallback; a query of only numbers keeps the old one-phrase match.
        const findIds = async (query: string, parsed: ParsedQuery, how: 'all' | 'any') => {
          const parts = parsed.words.length > 0
            ? parsed.words.map((w) => Prisma.sql`(${nameNorm} LIKE ANY (${likeAny(w.variants)}::text[]) OR ${brandNorm} LIKE ANY (${likeAny(w.variants)}::text[]))`)
            : [Prisma.sql`(${nameNorm} LIKE ANY (${likeAny(expandSearch(query))}::text[]) OR ${brandNorm} LIKE ANY (${likeAny(expandSearch(query))}::text[]))`];
          // Which candidates reach the ranking: names where a WORD starts with
          // the (first) query word first («Γάλα …», «… Γάλα …»), then the rest.
          // Ordered by updated_at alone, «γάλα» (thousands of matches:
          // «γάλακτος» in every chocolate) kept an arbitrary 700.
          const head = parsed.words[0]?.text ?? normalizeSearchText(query);
          const rows = await prisma.$queryRaw<{ id: string }[]>`
            SELECT p.id
            FROM products p
            WHERE p.merged_into IS NULL
              ${imageClause}
              ${productSupermarketClause}
              ${chainsClause}
              AND (${Prisma.join(parts, how === 'all' ? ' AND ' : ' OR ')}${barcode})
            ORDER BY (${nameNorm} LIKE ${head + '%'} OR ${nameNorm} LIKE ${'% ' + head + '%'}) DESC,
              p.updated_at DESC
            LIMIT ${candidateLimit}
          `;
          return rows.map((r) => r.id);
        };
        const findBoth = async (query: string, parsed: ParsedQuery) => {
          const ids = await findIds(query, parsed, 'all');
          // Only to fill out real matches, never instead of them (see search-deals).
          if (ids.length === 0 || ids.length >= 8 || parsed.words.length < 2) return ids;
          return [...new Set([...ids, ...(await findIds(query, parsed, 'any'))])];
        };

        const parsed = parseQuery(q);
        const queries = [q];
        let ids = await findBoth(q, parsed);
        // Little or nothing: a typo («nescfe», «απορυπαντικο»)? Corrected
        // against today's offer words; both spellings' results are ranked.
        if (ids.length < 8 && parsed.words.length > 0) {
          const fixed = correctQuery(parsed, vocabularyOf((await getSuggestIndex()).terms));
          if (fixed) {
            queries.push(fixed);
            ids = [...new Set([...ids, ...(await findBoth(fixed, parseQuery(fixed)))])];
          }
        }
        if (ids.length === 0) return { products: [], total: 0 };

        const rows = await prisma.product.findMany({
          where: {
            id: { in: ids },
            ...(filteredToOffers ? { discounts: { some: currentOfferWhere } } : {}),
          },
          select,
        });
        const scorers = queries.map((q) => makeScorer(q)).filter((f): f is NonNullable<typeof f> => f !== null);
        if (scorers.length === 0) return { products: [], total: 0 };
        // The free-from rule always from the query as typed (lib/search-rank).
        // Checked against the name the row SHOWS too (the offer's, lib/api/
        // product-row): Σκλαβενίτης' regular «Πένες Τρικολόρε» sat on the
        // «Πέννε … Χωρίς Γλουτένη» product record and showed for «gluten free».
        const scoreOf = (d: Parameters<(typeof scorers)[number]>[0], shown: string) =>
          (lacksAskedFreeFrom(queries[0], normalizeSearchText(d.productName)) || lacksAskedFreeFrom(queries[0], normalizeSearchText(shown))
            ? 0
            : Math.max(...scorers.map((f) => f(d))));
        const scored = rows
          .map((p: any) => {
            const offer = p.discounts[0] ?? null;
            const score = scoreOf({
              productName: p.name,
              description: [p.brand, p.unitInfo, offer?.description].filter(Boolean).join(' '),
              category: offer?.category ?? null,
              hotScore: offer?.hotScore ?? 0,
            }, offer?.productName || p.name);
            return { p, score };
          })
          .filter((x) => x.score > 0)
          // How well it matches first, THEN on offer: «offers first» put
          // «Μελιτζάνες Ιμάμ με φέτα» above every feta cheese (2026-12-02).
          // An offer still wins a tie (and its hotScore adds a little to score).
          .sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            const aOffer = a.p.discounts.length > 0;
            const bOffer = b.p.discounts.length > 0;
            if (aOffer !== bOffer) return aOffer ? -1 : 1;
            return new Date(b.p.updatedAt).getTime() - new Date(a.p.updatedAt).getTime();
          });

        const page = scored.slice(offset, offset + limit).map((x) => x.p);
        return { products: await attachLinkedPrices(await attachItems(await attachShelfPrices(mapRows(page), chains), chains), chains), total: scored.length };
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
        return { products: await attachLinkedPrices(await attachItems(await attachShelfPrices(mapRows(rows), chains), chains), chains), total };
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
          prisma.product.count({ where: baseWhere }),
        ]);
        return { products: await attachLinkedPrices(await attachItems(await attachShelfPrices(mapRows(rows), chains), chains), chains), total };
      }

      const withOfferWhere = compactWhere([...baseParts, { discounts: { some: currentOfferWhere } }]);
      const offerTotal = await prisma.product.count({ where: withOfferWhere });
      const rows: any[] = [];
      if (offset < offerTotal) {
        const take = Math.min(offset + limit, offerTotal);
        const offerRows = await prisma.product.findMany({
          where: withOfferWhere,
          select,
          orderBy: { updatedAt: 'desc' },
          take,
        });
        offerRows.sort((a: any, b: any) => {
          const ah = a.discounts[0]?.hotScore ?? 0;
          const bh = b.discounts[0]?.hotScore ?? 0;
          if (bh !== ah) return bh - ah;
          return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
        });
        rows.push(...offerRows.slice(offset, offset + limit));
      }
      // offers-mode rows all carry an offer; attachShelfPrices no-ops cheaply.
      return { products: await attachLinkedPrices(await attachItems(await attachShelfPrices(mapRows(rows), chains), chains), chains), total: offerTotal };
    } catch (error) {
      Sentry.captureException(error);
      console.error('Error fetching catalog products:', error);
      return { products: [], total: 0 };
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
    const now = new Date();
    const where = activePublicDealWhere(now);
    try {
      const [offerTotal, catalogTotal, bySm, byCat] = await Promise.all([
        prisma.discount.count({ where }),
        prisma.product.count({ where: { imageUrl: { not: null }, mergedIntoId: null } }),
        // Same rule as the store filter above: first surfaced there OR sold there.
        prisma.$queryRaw<{ supermarket: string; n: number }[]>`
          SELECT supermarket, count(*)::int AS n FROM (
            SELECT p.id, p.supermarket FROM products p
              WHERE p.image_url IS NOT NULL AND p.merged_into IS NULL AND p.supermarket IS NOT NULL
            UNION
            SELECT p.id, m.supermarket FROM products p JOIN chain_product_mappings m ON m.product_id = p.id
              WHERE p.image_url IS NOT NULL AND p.merged_into IS NULL
          ) x GROUP BY supermarket`,
        prisma.discount.groupBy({ by: ['category'], where, _count: { _all: true } }),
      ]);
      const bySupermarket: Record<string, number> = {};
      for (const r of bySm) if (r.supermarket) bySupermarket[r.supermarket] = r.n;
      const byOfferSm = await prisma.discount.groupBy({ by: ['supermarket'], where, _count: { _all: true } });
      const offerBySupermarket: Record<string, number> = {};
      for (const r of byOfferSm) if (r.supermarket) offerBySupermarket[r.supermarket] = r._count._all;
      const byCategory: Record<string, number> = {};
      for (const r of byCat) if (r.category) byCategory[r.category] = r._count._all;
      return { offerTotal, catalogTotal, bySupermarket, offerBySupermarket, byCategory };
    } catch (error) {
      Sentry.captureException(error);
      console.error('Error fetching catalog facets:', error);
      return { offerTotal: 0, catalogTotal: 0, bySupermarket: {}, offerBySupermarket: {}, byCategory: {} };
    }
  });
}
