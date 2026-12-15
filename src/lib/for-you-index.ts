// The live-offer index behind «Για σένα»: every active public offer reduced to
// the ~10 facts ranking reads (lib/for-you Candidate). ~17 000 offers is far
// beyond unstable_cache's 2 MB entry limit as full cards (measured 2026-12-15:
// 15.7 MB), so the index is read per aisle — one slim shard each — and the full
// card rows are fetched only for the few winners (actions/get-for-you).
import prisma from '@/lib/prisma';
import { activePublicDealWhere } from '@/lib/public-deal-filters';
import { DEPARTMENTS } from '@/lib/categories';
import { browsePlace, browseType } from '@/lib/browse-tree';
import { isStaple } from '@/lib/hotness';
import type { Candidate } from '@/lib/for-you';

/** Shard keys: each department, plus '' for everything outside them. */
export const FOR_YOU_SHARDS: string[] = [...DEPARTMENTS, ''];

const SLIM = {
  id: true, productId: true, supermarket: true, productName: true, category: true,
  discountedPrice: true, discountPercent: true, impliedPercent: true,
  comparisonCount: true, isCheapestInCluster: true, hotScore: true,
} as const;

export async function loadForYouShard(category: string): Promise<Candidate[]> {
  const where = category
    ? { category }
    : { category: { notIn: [...DEPARTMENTS] } };
  const rows = await prisma.discount.findMany({ where: activePublicDealWhere(new Date(), where), select: SLIM });
  // Brands in ONE query by id array: Prisma's own relation select sends the ids
  // in chunks and took 13 s for the whole catalogue against 0.4 s this way.
  const ids = [...new Set(rows.map((r) => r.productId).filter((p): p is string => !!p))];
  const brandOf = new Map<string, string>();
  if (ids.length > 0) {
    const found = await prisma.$queryRaw<{ id: string; brand: string | null }[]>`
      select id::text as id, brand from products where id = any(${ids}::uuid[]) and brand is not null`;
    for (const f of found) if (f.brand) brandOf.set(f.id, f.brand);
  }
  return rows.map((r) => {
    const place = browsePlace(r.productName, r.category);
    return {
      id: r.id,
      productId: r.productId,
      brand: (r.productId && brandOf.get(r.productId)) || null,
      type: (place && browseType(place)?.key) || null,
      category: r.category,
      chain: r.supermarket,
      price: r.discountedPrice,
      hot: r.hotScore,
      pct: r.discountPercent ?? r.impliedPercent ?? null,
      cheapest: (r.comparisonCount ?? 0) >= 2 ? !!r.isCheapestInCluster : null,
      // Same rule as the home's first rails (actions/get-feed `staple`).
      staple: isStaple(r.productName) && r.category !== 'Προσωπική Φροντίδα',
    };
  });
}
