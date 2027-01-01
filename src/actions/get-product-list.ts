'use server';

// «Όλα τα προϊόντα» v2 for the app (GET /api/v1/products?v=2, owner
// 2026-12-16): every product of a search or of a browse branch, each with the
// price at every store today, its kind («Τι είδους;») and its brand
// (lib/product-list). The phone narrows, counts and sorts on its own, so a
// chip tap never waits for the network. One shared list per search / branch
// (lib/shared-list), built again after every import.
import prisma from '@/lib/prisma';
import * as Sentry from '@sentry/nextjs';
import { z } from 'zod';
import { activePublicDealWhere } from '@/lib/public-deal-filters';
import { PRICE_FOR_ALL } from '@/lib/offer-kinds';
import { RETIRED_SUPERMARKET_IDS } from '@/lib/constants';
import { SHELF_LAST_SEEN_MAX_AGE_DAYS } from '@/lib/shelf-comparison';
import { rankCatalogRows, recallCatalogSearch, searchedAsShown } from '@/lib/catalog-search';
import { isStrongMatch } from '@/lib/search-rank';
import { planTypeFacets, typeOf } from '@/lib/search-facets';
import { isBrowsePath } from '@/lib/browse-tree';
import { resolveImage } from '@/lib/api/deal-card';
import { shownSize, unitPrice } from '@/lib/pack-info';
import { nameByKilo, PER_KILO_NOTE } from '@/lib/offer-unit';
import { sharedList } from '@/lib/shared-list';
import { mixMakers, wantPoints } from '@/lib/list-order';
import { parseQuery } from '@/lib/search-query';
import { LIST_CAP, assignBrands, orderList, storePrices, withoutMakerNote, type ListProduct, type ProductListResponse } from '@/lib/product-list';

const Id = z.string().regex(/^[a-z]{2,20}$/);
// A search or a branch of the «Όλα τα προϊόντα» tree, never both.
const Input = z.object({
  q: z.string().trim().min(2).max(80).optional(),
  browse: z.object({ cat: Id, sub: Id.optional(), leaf: Id.optional() }).optional(),
}).refine((x) => !!x.q !== !!x.browse, 'q or browse');
export type ProductListInput = z.input<typeof Input>;

// Ranked products looked at: enough for the cap once those without any price
// today are dropped, without pricing 1,800 candidates.
const EXAMINE = 1200;
const RETIRED = [...RETIRED_SUPERMARKET_IDS] as string[];

type Row = {
  id: string;
  name: string;
  brand: string | null;
  unitInfo: string | null;
  imageUrl: string | null;
  updatedAt: Date;
  browseCat: string | null;
  browseSub: string | null;
  browseLeaf: string | null;
  discounts: { productName: string; description: string | null; category: string; hotScore: number | null }[];
};

async function load(q: string | null, cat: string | null, sub: string | null, leaf: string | null): Promise<ProductListResponse> {
  const now = new Date();
  const base = {
    id: true, name: true, brand: true, unitInfo: true, imageUrl: true, updatedAt: true,
    browseCat: true, browseSub: true, browseLeaf: true,
  };
  const select = {
    ...base,
    // The search scorer reads the hottest live offer's words (as on the
    // website). A shelf is not scored, so it skips this join (3 s → 0.2 s on
    // «Προσωπική Φροντίδα»); prices come from the offers query below.
    discounts: {
      where: activePublicDealWhere(now),
      orderBy: [{ hotScore: 'desc' as const }, { discountedPrice: 'asc' as const }],
      take: 1,
      select: { productName: true, description: true, category: true, hotScore: true },
    },
  };

  let ranked: { p: Row; score: number }[];
  let searchedAs: string | null = null;
  if (q) {
    const found = await recallCatalogSearch(q, { scope: 'all', mode: 'catalog', candidateLimit: 1800 });
    const { ids, queries } = found;
    searchedAs = searchedAsShown(q, found.searchedAs);
    if (ids.length === 0) return { query: q, total: 0, products: [], types: [], brands: [] };
    const rows = (await prisma.product.findMany({ where: { id: { in: ids } }, select })) as Row[];
    ranked = rankCatalogRows(queries, rows);
  } else {
    const where: Record<string, unknown> = { mergedIntoId: null, browseCat: cat };
    if (sub) where.browseSub = sub;
    if (leaf) where.browseLeaf = leaf;
    // What is on offer first: «Γενικό καθάρισμα» holds 2,050 products, and the
    // cut below kept any 1,200 of them.
    const live = await prisma.discount.findMany({
      where: activePublicDealWhere(now, { product: where }),
      orderBy: [{ hotScore: 'desc' }, { id: 'asc' }],
      select: { productId: true },
    });
    const onOffer = [...new Set(live.flatMap((d) => d.productId ?? []))].slice(0, EXAMINE);
    const [offered, others] = await Promise.all([
      onOffer.length > 0 ? prisma.product.findMany({ where: { id: { in: onOffer } }, select: base }) : [],
      onOffer.length < EXAMINE
        ? prisma.product.findMany({ where: { ...where, id: { notIn: onOffer } }, select: base, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], take: EXAMINE - onOffer.length })
        : [],
    ]);
    const rows = [...offered, ...others];
    ranked = rows.map((p) => ({ p: { ...p, discounts: [] }, score: 0 }));
  }
  ranked = ranked.slice(0, EXAMINE);
  const ids = ranked.map((r) => r.p.id);
  if (ids.length === 0) return { query: q ?? '', total: 0, products: [], types: [], brands: [] };

  const [offers, shelf, maps] = await Promise.all([
    prisma.discount.findMany({
      where: activePublicDealWhere(now, { AND: [PRICE_FOR_ALL], productId: { in: ids }, supermarket: { notIn: RETIRED } }),
      select: { id: true, productId: true, supermarket: true, discountedPrice: true, originalPrice: true, discountPercent: true, validUntil: true, chainItemcode: true },
    }),
    // Each store's latest regular price, only while the store still lists it
    // (lib/shelf-comparison).
    prisma.$queryRaw<{ pid: string; chain: string; code: string | null; price: number }[]>`
      SELECT DISTINCT ON (product_id, supermarket) product_id::text AS pid, supermarket AS chain, chain_itemcode AS code, price::float AS price
      FROM price_snapshots
      WHERE product_id = ANY (${ids}::uuid[]) AND kind = 'normal'
        AND last_seen_at > now() - make_interval(days => ${SHELF_LAST_SEEN_MAX_AGE_DAYS})
        AND supermarket <> ALL (${RETIRED}::text[])
      ORDER BY product_id, supermarket, recorded_at DESC`,
    prisma.chainProductMapping.findMany({
      where: { productId: { in: ids }, supermarket: { notIn: RETIRED } },
      select: { productId: true, supermarket: true, chainItemcode: true },
    }),
  ]);
  const codes = new Map<string, string>();
  for (const m of maps) if (!codes.has(`${m.productId}#${m.supermarket}`)) codes.set(`${m.productId}#${m.supermarket}`, m.chainItemcode);
  const prices = storePrices(
    offers.filter((o) => o.productId && o.supermarket).map((o) => ({
      productId: o.productId!, chain: o.supermarket!, price: o.discountedPrice, was: o.originalPrice, pct: o.discountPercent,
      offerId: o.id, until: o.validUntil, code: o.chainItemcode,
    })),
    shelf.map((s) => ({ productId: s.pid, chain: s.chain, price: s.price, code: s.code })),
    codes,
  );

  // Only what a store sells today: a product without any price is not listed.
  const priced = ranked.filter((r) => (prices.get(r.p.id)?.length ?? 0) > 0);
  const kinds = priced.map((r) => typeOf({ productName: r.p.name, ptype: [r.p.browseCat, r.p.browseSub, r.p.browseLeaf].filter(Boolean).join('/') }));
  const top = priced.reduce((t, r) => Math.max(t, r.score), 0);
  const { facets, pool } = planTypeFacets(kinds, priced.map((r) => (q ? isStrongMatch(r.score, top) : true)));
  const typeKeys = new Set(facets.map((f) => f.key));
  const rows = priced.map((r, i) => ({
    score: r.score,
    product: {
      id: r.p.id,
      name: withoutMakerNote(nameByKilo(r.p.name) ?? r.p.name),
      size: nameByKilo(r.p.name) ? PER_KILO_NOTE : shownSize(r.p.name, r.p.unitInfo),
      image: resolveImage({ imageUrl: r.p.imageUrl, product: null }),
      brand: r.p.brand,
      type: pool[i] && kinds[i] && typeKeys.has(kinds[i]!.key) ? kinds[i]!.key : null,
      prices: prices.get(r.p.id)!,
    } satisfies ListProduct,
  }));
  const typed = q ? parseQuery(q) : null;
  const want = wantPoints(rows.map(({ product: p }, i) => ({
    id: p.id, name: p.name, stores: p.prices.length, offer: p.prices.some((x) => x.offer), photo: !!p.image,
    shelf: { cat: priced[i].p.browseCat, sub: priced[i].p.browseSub, leaf: priced[i].p.browseLeaf },
    unit: unitPrice(p.size ? `${p.name} ${p.size}` : p.name, p.prices[0].price),
  })), typed ? typed.words.length + typed.numbers.length : 1);
  const makers = new Map(assignBrands(rows.map((r) => r.product)).keys.map((k, i) => [rows[i].product.id, k]));
  const sorted = orderList(rows.map((r) => ({ ...r, want: want.get(r.product.id) ?? 0 })));
  const products = mixMakers(sorted, (r) => makers.get(r.product.id) ?? null).slice(0, LIST_CAP).map((r) => r.product);
  const { keys, brands } = assignBrands(products);
  return {
    query: q ?? '',
    total: priced.length,
    products: products.map((p, i) => ({ ...p, brand: keys[i] })),
    types: facets.map((f) => ({ key: f.key, label: f.label })),
    brands,
    ...(searchedAs ? { searchedAs } : {}),
  };
}

const cached = sharedList('product-list:v5', load);

export async function getProductList(raw: ProductListInput): Promise<{ success: boolean; data: ProductListResponse | null; error?: string }> {
  return await Sentry.withServerActionInstrumentation('getProductList', { recordResponse: false }, async () => {
    const parsed = Input.safeParse(raw);
    if (!parsed.success) return { success: false, data: null, error: 'invalid input' };
    const { q, browse } = parsed.data;
    if (q) return { success: true, data: await cached(q.replace(/\s+/g, ' ').toLocaleLowerCase('el'), null, null, null) };
    const { cat, sub, leaf } = browse!;
    if (!isBrowsePath(cat, sub ?? null, leaf ?? null)) return { success: false, data: null, error: 'unknown branch' };
    return { success: true, data: await cached(null, cat, sub ?? null, leaf ?? null) };
  });
}
